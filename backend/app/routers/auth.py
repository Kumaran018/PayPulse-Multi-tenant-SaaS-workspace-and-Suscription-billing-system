from datetime import datetime, timezone
import re

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.audit import log_audit_event
from app.auth import create_access_token, ensure_membership, hash_password, verify_password
from app.database import get_db
from app.memberships import count_org_members
from app.models import (
    AuthResponse,
    LoginRequest,
    MemberRegisterRequest,
    PLAN_CONFIG,
    RegisterRequest,
)
from app.serializers import serialize_organization, serialize_user

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
async def register(
    payload: RegisterRequest,
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    normalized_email = payload.email.strip().lower()
    existing_user = await db.users.find_one({"email": normalized_email})
    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists",
        )

    now = datetime.now(timezone.utc)
    free_plan = PLAN_CONFIG["FREE"]
    company_name = payload.companyName.strip()
    user_name = payload.name.strip()

    org_doc = {
        "companyName": company_name,
        "ownerId": "",
        "plan": "FREE",
        "memberLimit": free_plan["memberLimit"],
        "taskLimit": free_plan["taskLimit"],
        "vaultLimit": free_plan["vaultLimit"],
        "createdAt": now,
    }
    org_result = await db.organizations.insert_one(org_doc)
    org_id = str(org_result.inserted_id)

    user_doc = {
        "name": user_name,
        "email": normalized_email,
        "passwordHash": hash_password(payload.password),
        "organizationId": org_id,
        "role": "Owner",
        "createdAt": now,
    }
    user_result = await db.users.insert_one(user_doc)
    user_id = str(user_result.inserted_id)

    await db.organizations.update_one(
        {"_id": org_result.inserted_id},
        {"$set": {"ownerId": user_id}},
    )
    await ensure_membership(db, user_id, org_id, "Owner")
    await log_audit_event(
        db,
        organization_id=org_id,
        actor_name=user_name,
        actor_role="Owner",
        action="WORKSPACE_CREATED",
        details=f"Created workspace '{company_name}' on FREE plan",
    )

    org_doc["_id"] = org_result.inserted_id
    org_doc["ownerId"] = user_id
    user_doc["_id"] = user_result.inserted_id

    token = create_access_token(
        user_id=user_id,
        organization_id=org_id,
        role="Owner",
        email=normalized_email,
    )

    return AuthResponse(
        access_token=token,
        user=serialize_user(user_doc, org_id, "Owner"),
        organization=serialize_organization(org_doc),
    )


@router.post("/register-member", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
async def register_member(
    payload: MemberRegisterRequest,
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    normalized_email = payload.email.strip().lower()
    existing_user = await db.users.find_one({"email": normalized_email})
    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists. Please use Member Log In.",
        )

    raw_target = payload.companyName.strip()
    extracted_token = (
        raw_target.split("/accept-invite/")[-1].split("?")[0].strip().strip("/")
        if "/accept-invite/" in raw_target
        else raw_target
    )

    matched_invite = await db.invites.find_one(
        {"token": extracted_token, "status": "PENDING"}
    )
    if matched_invite:
        if matched_invite["email"] != normalized_email:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"This invite link belongs to {matched_invite['email']}.",
            )
        org_id = matched_invite["organizationId"]
        org_doc = (
            await db.organizations.find_one({"_id": ObjectId(org_id)})
            if ObjectId.is_valid(org_id)
            else None
        )
        if not org_doc:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Workspace organization not found",
            )
        assigned_role = matched_invite.get("role") or "Member"
        if assigned_role == "Owner":
            assigned_role = "Member"
    else:
        org_doc = await db.organizations.find_one(
            {"companyName": {"$regex": f"^{re.escape(raw_target)}$", "$options": "i"}}
        )
        if not org_doc:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Company workspace '{raw_target}' was not found. Enter the exact company name or paste your invite link.",
            )
        org_id = str(org_doc["_id"])
        matched_invite = await db.invites.find_one(
            {"organizationId": org_id, "email": normalized_email, "status": "PENDING"}
        )
        assigned_role = (
            matched_invite.get("role") if matched_invite else None
        ) or "Member"
        if assigned_role == "Owner":
            assigned_role = "Member"

    member_count = await count_org_members(db, org_id)
    member_limit = org_doc.get("memberLimit", 10)
    if member_limit != -1 and member_count >= member_limit:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "SEAT_LIMIT_REACHED",
                "message": (
                    f"Seat limit reached ({member_count}/{member_limit}) in "
                    f"{org_doc['companyName']}. Ask the Workspace Owner to upgrade the plan."
                ),
            },
        )

    now = datetime.now(timezone.utc)
    user_name = payload.name.strip()
    user_doc = {
        "name": user_name,
        "email": normalized_email,
        "passwordHash": hash_password(payload.password),
        "organizationId": org_id,
        "role": assigned_role,
        "createdAt": now,
    }
    user_result = await db.users.insert_one(user_doc)
    user_id = str(user_result.inserted_id)
    user_doc["_id"] = user_result.inserted_id

    await ensure_membership(db, user_id, org_id, assigned_role)
    if matched_invite:
        await db.invites.update_one(
            {"_id": matched_invite["_id"]},
            {"$set": {"status": "ACCEPTED", "acceptedAt": now}},
        )

    await log_audit_event(
        db,
        organization_id=org_id,
        actor_name=user_name,
        actor_role=assigned_role,
        action="MEMBER_INVITED",
        details=f"{user_name} ({normalized_email}) signed up via Member Portal as {assigned_role}",
    )

    token = create_access_token(
        user_id=user_id,
        organization_id=org_id,
        role=assigned_role,
        email=normalized_email,
    )

    return AuthResponse(
        access_token=token,
        user=serialize_user(user_doc, org_id, assigned_role),
        organization=serialize_organization(org_doc),
    )


@router.post("/login", response_model=AuthResponse)
async def login(
    payload: LoginRequest,
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    normalized_email = payload.email.strip().lower()
    user_doc = await db.users.find_one({"email": normalized_email})
    if not user_doc or not verify_password(payload.password, user_doc["passwordHash"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    user_id = str(user_doc["_id"])
    org_id = user_doc["organizationId"]
    role = user_doc["role"]

    if not ObjectId.is_valid(org_id):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Workspace organization not found",
        )

    org_doc = await db.organizations.find_one({"_id": ObjectId(org_id)})
    if not org_doc:
        # Fallback to first valid membership if primary org no longer exists
        membership = await db.memberships.find_one({"userId": user_id})
        if not membership or not ObjectId.is_valid(membership["organizationId"]):
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Workspace organization not found",
            )
        org_id = membership["organizationId"]
        role = membership["role"]
        org_doc = await db.organizations.find_one({"_id": ObjectId(org_id)})
        if not org_doc:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Workspace organization not found",
            )
    else:
        membership = await ensure_membership(db, user_id, org_id, role)
        role = membership["role"]

    if payload.portal == "owner" and role != "Owner":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"This account ({role}) is a Member account and can only sign in via Member Login.",
        )
    if payload.portal == "member" and role == "Owner":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Workspace Owner accounts can only sign in via Owner Login.",
        )

    token = create_access_token(
        user_id=user_id,
        organization_id=org_id,
        role=role,
        email=user_doc["email"],
    )

    return AuthResponse(
        access_token=token,
        user=serialize_user(user_doc, org_id, role),
        organization=serialize_organization(org_doc),
    )
