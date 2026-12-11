from datetime import datetime, timezone
import secrets
from typing import Any, Dict, List, Optional

from bson import ObjectId
from fastapi import APIRouter, Body, Depends, HTTPException, Request, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.audit import log_audit_event
from app.auth import (
    create_access_token,
    ensure_membership,
    get_current_user,
    get_optional_user,
    hash_password,
    parse_object_id,
    require_management,
    require_roles,
    verify_password,
)
from app.config import get_settings
from app.database import get_db
from app.email_service import (
    build_invite_url,
    send_invite_email,
    test_smtp_connection,
)
from app.memberships import count_org_members, get_org_member, list_org_members
from app.models import (
    AcceptInviteRequest,
    AddMemberRequest,
    AuthResponse,
    CreateInviteRequest,
    CustomRoleCreateRequest,
    CustomRoleResponse,
    InviteResponse,
    MANAGEMENT_ROLES,
    SmtpConfigRequest,
    SmtpConfigStatusResponse,
    TeamMemberResponse,
    UpdateMemberRoleRequest,
)
from app.serializers import (
    serialize_custom_role,
    serialize_invite,
    serialize_organization,
    serialize_team_member,
    serialize_user,
)

router = APIRouter(prefix="/api/team", tags=["Team"])

PRESET_ROLES = {
    "Admin",
    "CEO",
    "CTO",
    "CFO",
    "COO",
    "VP of Engineering",
    "Director",
    "Senior Manager",
    "Manager",
    "Engineering Manager",
    "Product Manager",
    "Project Manager",
    "Team Lead",
    "HR Manager",
    "Finance Manager",
    "Operations Manager",
    "Sales Manager",
    "Marketing Lead",
    "Principal Engineer",
    "Senior Developer",
    "Developer",
    "QA Engineer",
    "DevOps Engineer",
    "UI/UX Designer",
    "Accountant",
    "Financial Analyst",
    "Data Analyst",
    "Analyst",
    "HR Executive",
    "Operations Associate",
    "Account Executive",
    "Customer Success",
    "Support Specialist",
    "Legal Counsel",
    "Member",
    "Intern",
}


def _normalize_assignable_role(raw_role: str) -> str:
    role_name = raw_role.strip()
    if len(role_name) < 2:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Role name must be at least 2 characters long.",
        )
    if role_name.lower() == "owner":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "OWNER_ROLE_LOCKED",
                "message": "The Owner role is reserved for the workspace creator.",
            },
        )
    return role_name


async def _ensure_custom_role_if_new(
    db: AsyncIOMotorDatabase,
    organization_id: str,
    role_name: str,
    access_level: Optional[str],
    actor_name: str,
    actor_role: str,
) -> None:
    if role_name in PRESET_ROLES:
        return
    existing = await db.custom_roles.find_one(
        {"organizationId": organization_id, "name": role_name}
    )
    if existing:
        return
    effective_level = access_level or (
        "Management" if role_name in MANAGEMENT_ROLES else "Contributor"
    )
    await db.custom_roles.insert_one(
        {
            "organizationId": organization_id,
            "name": role_name,
            "accessLevel": effective_level,
            "description": f"Custom workspace role ({effective_level} access)",
            "createdBy": actor_name,
            "createdAt": datetime.now(timezone.utc),
        }
    )
    await log_audit_event(
        db,
        organization_id=organization_id,
        actor_name=actor_name,
        actor_role=actor_role,
        action="ROLE_CREATED",
        details=f"Created custom role '{role_name}' ({effective_level} access)",
    )


@router.get("/roles", response_model=List[CustomRoleResponse])
async def list_custom_roles(
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    org_id = current_user["organizationId"]
    docs = await db.custom_roles.find({"organizationId": org_id}).sort(
        "createdAt", 1
    ).to_list(length=500)
    return [serialize_custom_role(doc) for doc in docs]


@router.post("/roles", response_model=CustomRoleResponse, status_code=status.HTTP_201_CREATED)
async def create_custom_role(
    payload: CustomRoleCreateRequest,
    current_user: Dict[str, Any] = Depends(require_management),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    org_id = current_user["organizationId"]
    role_name = _normalize_assignable_role(payload.name)

    if role_name in PRESET_ROLES:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"'{role_name}' is already available as a built-in role.",
        )

    existing = await db.custom_roles.find_one(
        {"organizationId": org_id, "name": role_name}
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Custom role '{role_name}' already exists in this workspace.",
        )

    role_doc = {
        "organizationId": org_id,
        "name": role_name,
        "accessLevel": payload.accessLevel,
        "description": payload.description.strip()
        or f"Custom workspace role ({payload.accessLevel} access)",
        "createdBy": current_user["name"],
        "createdAt": datetime.now(timezone.utc),
    }
    res = await db.custom_roles.insert_one(role_doc)
    role_doc["_id"] = res.inserted_id

    await log_audit_event(
        db,
        organization_id=org_id,
        actor_name=current_user["name"],
        actor_role=current_user["role"],
        action="ROLE_CREATED",
        details=f"Created custom role '{role_name}' ({payload.accessLevel} access)",
    )

    return serialize_custom_role(role_doc)


@router.delete("/roles/{role_id}", status_code=status.HTTP_200_OK)
async def delete_custom_role(
    role_id: str,
    current_user: Dict[str, Any] = Depends(require_management),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    org_id = current_user["organizationId"]
    role_oid = parse_object_id(role_id, label="roleId")
    res = await db.custom_roles.delete_one(
        {"_id": role_oid, "organizationId": org_id}
    )
    if res.deleted_count == 0:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Custom role not found in this workspace",
        )
    return {"message": "Custom role deleted", "id": role_id}


@router.get("", response_model=List[TeamMemberResponse])
async def list_team_members(
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    org_id = current_user["organizationId"]
    pairs = await list_org_members(db, org_id)
    return [serialize_team_member(u, org_id, role) for u, role in pairs]


@router.post("", response_model=TeamMemberResponse, status_code=status.HTTP_201_CREATED)
async def add_team_member(
    payload: AddMemberRequest,
    current_user: Dict[str, Any] = Depends(require_management),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    org_id = current_user["organizationId"]
    org_doc = current_user["organization"]
    role_name = _normalize_assignable_role(payload.role)

    member_count = await count_org_members(db, org_id)
    if org_doc["memberLimit"] != -1 and member_count >= org_doc["memberLimit"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "SEAT_LIMIT_REACHED",
                "message": (
                    f"Seat limit reached ({member_count}/{org_doc['memberLimit']}) on the "
                    f"{org_doc['plan']} plan. Upgrade your plan for more team seats."
                ),
            },
        )

    normalized_email = payload.email.strip().lower()
    existing_user = await db.users.find_one({"email": normalized_email})
    if existing_user:
        existing_id = str(existing_user["_id"])
        already_in_org = await db.memberships.find_one(
            {"userId": existing_id, "organizationId": org_id}
        )
        if already_in_org:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This user is already a member of your workspace",
            )
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A PayPulse user with this email already exists. Use 'Send Invite Link' to invite them into this workspace.",
        )

    await _ensure_custom_role_if_new(
        db,
        org_id,
        role_name,
        payload.accessLevel,
        current_user["name"],
        current_user["role"],
    )

    member_name = payload.name.strip()
    member_doc = {
        "name": member_name,
        "email": normalized_email,
        "passwordHash": hash_password(payload.tempPassword),
        "organizationId": org_id,
        "role": role_name,
        "createdAt": datetime.now(timezone.utc),
    }
    result = await db.users.insert_one(member_doc)
    member_doc["_id"] = result.inserted_id
    await ensure_membership(db, str(result.inserted_id), org_id, role_name)

    await log_audit_event(
        db,
        organization_id=org_id,
        actor_name=current_user["name"],
        actor_role=current_user["role"],
        action="MEMBER_INVITED",
        details=f"Added {member_name} ({normalized_email}) as {role_name}",
    )

    return serialize_team_member(member_doc, org_id, role_name)


@router.get("/invites", response_model=List[InviteResponse])
async def list_invites(
    current_user: Dict[str, Any] = Depends(require_management),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    org_id = current_user["organizationId"]
    docs = await db.invites.find({"organizationId": org_id}).sort(
        "createdAt", -1
    ).to_list(length=100)
    return [serialize_invite(doc) for doc in docs]


@router.post("/invites", response_model=InviteResponse, status_code=status.HTTP_201_CREATED)
async def create_invite(
    payload: CreateInviteRequest,
    request: Request,
    current_user: Dict[str, Any] = Depends(require_management),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    org_id = current_user["organizationId"]
    org_doc = current_user["organization"]
    role_name = _normalize_assignable_role(payload.role)

    member_count = await count_org_members(db, org_id)
    if org_doc["memberLimit"] != -1 and member_count >= org_doc["memberLimit"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "SEAT_LIMIT_REACHED",
                "message": (
                    f"Seat limit reached ({member_count}/{org_doc['memberLimit']}) on the "
                    f"{org_doc['plan']} plan. Upgrade your plan for more team seats."
                ),
            },
        )

    normalized_email = payload.email.strip().lower()
    existing_user = await db.users.find_one({"email": normalized_email})
    if existing_user:
        already_in_org = await db.memberships.find_one(
            {"userId": str(existing_user["_id"]), "organizationId": org_id}
        )
        if already_in_org:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This user is already a member of your workspace",
            )

    await _ensure_custom_role_if_new(
        db,
        org_id,
        role_name,
        payload.accessLevel,
        current_user["name"],
        current_user["role"],
    )

    token = secrets.token_urlsafe(24)
    origin = payload.frontendOrigin or request.headers.get("origin")
    invite_url = build_invite_url(token, frontend_origin=origin, prefer_lan=True)
    smtp_override = await db.smtp_configs.find_one({"organizationId": org_id})

    email_result = await send_invite_email(
        recipient_email=normalized_email,
        company_name=org_doc["companyName"],
        role=role_name,
        invited_by=current_user["name"],
        invite_url=invite_url,
        smtp_override=smtp_override,
    )

    invite_doc = {
        "organizationId": org_id,
        "companyName": org_doc["companyName"],
        "email": normalized_email,
        "role": role_name,
        "token": token,
        "status": "PENDING",
        "invitedBy": current_user["name"],
        "inviteUrl": invite_url,
        "phone": "".join(ch for ch in (payload.phone or "") if ch.isdigit()) or None,
        "emailSent": email_result["sent"],
        "emailStatus": email_result["status"],
        "emailMessage": email_result["message"],
        "createdAt": datetime.now(timezone.utc),
    }
    result = await db.invites.insert_one(invite_doc)
    invite_doc["_id"] = result.inserted_id

    await log_audit_event(
        db,
        organization_id=org_id,
        actor_name=current_user["name"],
        actor_role=current_user["role"],
        action="MEMBER_INVITED",
        details=f"Generated invite link for {normalized_email} ({role_name}) [email: {email_result['status']}]",
    )

    return serialize_invite(invite_doc)


@router.post("/invites/{invite_id}/resend", response_model=InviteResponse)
async def resend_invite_email(
    invite_id: str,
    request: Request,
    current_user: Dict[str, Any] = Depends(require_management),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    org_id = current_user["organizationId"]
    oid = parse_object_id(invite_id, "invite")
    invite_doc = await db.invites.find_one({"_id": oid, "organizationId": org_id})
    if not invite_doc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Invitation not found in this workspace.",
        )

    origin = request.headers.get("origin")
    invite_url = build_invite_url(
        invite_doc["token"], frontend_origin=origin, prefer_lan=True
    )
    smtp_override = await db.smtp_configs.find_one({"organizationId": org_id})
    email_result = await send_invite_email(
        recipient_email=invite_doc["email"],
        company_name=invite_doc["companyName"],
        role=invite_doc["role"],
        invited_by=current_user["name"],
        invite_url=invite_url,
        smtp_override=smtp_override,
    )

    await db.invites.update_one(
        {"_id": oid, "organizationId": org_id},
        {
            "$set": {
                "inviteUrl": invite_url,
                "emailSent": email_result["sent"],
                "emailStatus": email_result["status"],
                "emailMessage": email_result["message"],
            }
        },
    )
    updated = await db.invites.find_one({"_id": oid, "organizationId": org_id})
    return serialize_invite(updated)


@router.delete("/invites/{invite_id}", status_code=status.HTTP_200_OK)
async def delete_invite(
    invite_id: str,
    current_user: Dict[str, Any] = Depends(require_roles("Owner")),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    org_id = current_user["organizationId"]
    oid = parse_object_id(invite_id, "invite")
    invite_doc = await db.invites.find_one({"_id": oid, "organizationId": org_id})
    if not invite_doc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Invitation not found in this workspace.",
        )

    await db.invites.delete_one({"_id": oid, "organizationId": org_id})
    await log_audit_event(
        db,
        organization_id=org_id,
        actor_name=current_user["name"],
        actor_role=current_user["role"],
        action="INVITE_REVOKED",
        details=f"Deleted invite link for {invite_doc['email']} ({invite_doc['role']}, {invite_doc.get('status', 'PENDING')})",
    )
    return {"message": "Invite link deleted", "id": invite_id}


@router.get("/smtp-config", response_model=SmtpConfigStatusResponse)
async def get_smtp_config(
    current_user: Dict[str, Any] = Depends(require_management),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    org_id = current_user["organizationId"]
    doc = await db.smtp_configs.find_one({"organizationId": org_id})
    if doc and doc.get("smtpUser") and doc.get("smtpPassword"):
        return SmtpConfigStatusResponse(
            configured=True,
            smtpHost=doc.get("smtpHost", "smtp.gmail.com"),
            smtpPort=int(doc.get("smtpPort", 587)),
            smtpUser=doc.get("smtpUser", ""),
            fromEmail=doc.get("fromEmail", ""),
        )
    settings = get_settings()
    env_ok = bool(settings.SMTP_HOST and settings.SMTP_USER and settings.SMTP_PASSWORD)
    return SmtpConfigStatusResponse(
        configured=env_ok,
        smtpHost=settings.SMTP_HOST if env_ok else "smtp.gmail.com",
        smtpPort=settings.SMTP_PORT if env_ok else 587,
        smtpUser=settings.SMTP_USER if env_ok else "",
        fromEmail=settings.SMTP_FROM_EMAIL if env_ok else "",
    )


@router.post("/smtp-config", response_model=SmtpConfigStatusResponse)
async def save_smtp_config(
    payload: SmtpConfigRequest,
    current_user: Dict[str, Any] = Depends(require_management),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    org_id = current_user["organizationId"]
    now = datetime.now(timezone.utc)
    clean_password = payload.smtpPassword.replace(" ", "").strip()

    check = await test_smtp_connection(
        host=payload.smtpHost.strip(),
        port=payload.smtpPort,
        user=payload.smtpUser.strip(),
        password=clean_password,
        use_tls=payload.useTls,
    )
    if not check["ok"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=check["message"],
        )

    await db.smtp_configs.update_one(
        {"organizationId": org_id},
        {
            "$set": {
                "organizationId": org_id,
                "smtpHost": payload.smtpHost.strip(),
                "smtpPort": payload.smtpPort,
                "smtpUser": payload.smtpUser.strip(),
                "smtpPassword": clean_password,
                "fromEmail": (payload.fromEmail or payload.smtpUser).strip(),
                "useTls": payload.useTls,
                "updatedBy": current_user["name"],
                "updatedAt": now,
            }
        },
        upsert=True,
    )
    return SmtpConfigStatusResponse(
        configured=True,
        smtpHost=payload.smtpHost.strip(),
        smtpPort=payload.smtpPort,
        smtpUser=payload.smtpUser.strip(),
        fromEmail=(payload.fromEmail or payload.smtpUser).strip(),
    )


@router.get("/invites/info/{token}")
async def get_invite_info(
    token: str,
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    invite_doc = await db.invites.find_one({"token": token})
    if not invite_doc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Invitation link is invalid or does not exist",
        )

    existing_user = await db.users.find_one({"email": invite_doc["email"]})
    return {
        "companyName": invite_doc["companyName"],
        "email": invite_doc["email"],
        "role": invite_doc["role"],
        "status": invite_doc["status"],
        "invitedBy": invite_doc["invitedBy"],
        "userExists": bool(existing_user),
    }


@router.post("/invites/accept/{token}", response_model=AuthResponse)
async def accept_invite(
    token: str,
    payload: Optional[AcceptInviteRequest] = Body(default=None),
    current_user: Optional[Dict[str, Any]] = Depends(get_optional_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    invite_doc = await db.invites.find_one({"token": token})
    if not invite_doc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Invitation token not found",
        )
    if invite_doc["status"] != "PENDING":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This invitation has already been accepted",
        )

    org_id = invite_doc["organizationId"]
    org_doc = await db.organizations.find_one({"_id": ObjectId(org_id)})
    if not org_doc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Target organization workspace no longer exists",
        )

    member_count = await count_org_members(db, org_id)
    if org_doc["memberLimit"] != -1 and member_count >= org_doc["memberLimit"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "SEAT_LIMIT_REACHED",
                "message": (
                    f"Seat limit reached ({member_count}/{org_doc['memberLimit']}) in "
                    f"{org_doc['companyName']}. Ask the Owner to upgrade."
                ),
            },
        )

    target_email = invite_doc["email"]
    if payload and payload.email:
        if payload.email.strip().lower() != target_email:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Please use the invited email address ({target_email}).",
            )

    user_doc = await db.users.find_one({"email": target_email})

    if not user_doc:
        if not payload or not payload.password:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Gmail/Email and password are required to join via this invite.",
            )
        raw_name = (payload.name or "").strip()
        if not raw_name:
            prefix = target_email.split("@")[0].replace(".", " ").replace("_", " ").strip()
            raw_name = prefix.title() if prefix else "Team Member"
        user_doc = {
            "name": raw_name,
            "email": target_email,
            "passwordHash": hash_password(payload.password),
            "organizationId": org_id,
            "role": invite_doc["role"],
            "createdAt": datetime.now(timezone.utc),
        }
        res = await db.users.insert_one(user_doc)
        user_doc["_id"] = res.inserted_id
    else:
        if current_user and current_user["email"] != target_email:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"This invitation was issued for {target_email}.",
            )
        if not current_user:
            if not payload or not payload.password:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Please enter your password to accept this invitation.",
                )
            if not verify_password(payload.password, user_doc["passwordHash"]):
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Incorrect password for this invited email.",
                )

    user_id = str(user_doc["_id"])
    await ensure_membership(db, user_id, org_id, invite_doc["role"])
    await db.invites.update_one(
        {"_id": invite_doc["_id"]},
        {"$set": {"status": "ACCEPTED", "acceptedAt": datetime.now(timezone.utc)}},
    )

    await log_audit_event(
        db,
        organization_id=org_id,
        actor_name=user_doc["name"],
        actor_role=invite_doc["role"],
        action="MEMBER_INVITED",
        details=f"{user_doc['name']} ({target_email}) accepted workspace invite as {invite_doc['role']}",
    )

    jwt_token = create_access_token(
        user_id=user_id,
        organization_id=org_id,
        role=invite_doc["role"],
        email=target_email,
    )

    return AuthResponse(
        access_token=jwt_token,
        user=serialize_user(user_doc, org_id, invite_doc["role"]),
        organization=serialize_organization(org_doc),
    )


@router.patch("/{member_id}", response_model=TeamMemberResponse)
async def update_member_role(
    member_id: str,
    payload: UpdateMemberRoleRequest,
    current_user: Dict[str, Any] = Depends(require_management),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    org_id = current_user["organizationId"]
    parse_object_id(member_id, label="memberId")
    role_name = _normalize_assignable_role(payload.role)

    found = await get_org_member(db, org_id, member_id)
    if not found:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Team member not found in this organization",
        )
    target_user, membership = found

    if membership["role"] == "Owner":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "OWNER_ROLE_LOCKED",
                "message": "The workspace Owner role cannot be reassigned.",
            },
        )

    await _ensure_custom_role_if_new(
        db,
        org_id,
        role_name,
        payload.accessLevel,
        current_user["name"],
        current_user["role"],
    )

    old_role = membership["role"]
    await db.memberships.update_one(
        {"userId": member_id, "organizationId": org_id},
        {"$set": {"role": role_name}},
    )
    if target_user.get("organizationId") == org_id:
        await db.users.update_one(
            {"_id": target_user["_id"]},
            {"$set": {"role": role_name}},
        )

    await log_audit_event(
        db,
        organization_id=org_id,
        actor_name=current_user["name"],
        actor_role=current_user["role"],
        action="ROLE_UPDATED",
        details=f"Changed {target_user['name']} role from {old_role} to {role_name}",
    )

    return serialize_team_member(target_user, org_id, role_name)
