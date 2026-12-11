from datetime import datetime, timezone
from typing import Any, Dict, List

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.audit import log_audit_event
from app.auth import create_access_token, ensure_membership, get_current_user
from app.database import get_db
from app.models import (
    AuthResponse,
    CreateWorkspaceRequest,
    PLAN_CONFIG,
    WorkspaceMembershipItem,
)
from app.serializers import serialize_organization, serialize_user

router = APIRouter(prefix="/api/workspaces", tags=["Multi-Workspace"])


@router.get("", response_model=List[WorkspaceMembershipItem])
async def list_my_workspaces(
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    user_id = current_user["id"]
    active_org_id = current_user["organizationId"]

    # Ensure current active org is represented in memberships
    await ensure_membership(db, user_id, active_org_id, current_user["role"])

    memberships = await db.memberships.find({"userId": user_id}).sort(
        "createdAt", 1
    ).to_list(length=100)

    items: List[WorkspaceMembershipItem] = []
    for m in memberships:
        oid = m["organizationId"]
        if not ObjectId.is_valid(oid):
            continue
        org_doc = await db.organizations.find_one({"_id": ObjectId(oid)})
        if not org_doc:
            continue
        plan = org_doc.get("plan", "FREE")
        vault_limit = org_doc.get(
            "vaultLimit", PLAN_CONFIG.get(plan, PLAN_CONFIG["FREE"])["vaultLimit"]
        )
        items.append(
            WorkspaceMembershipItem(
                organizationId=oid,
                companyName=org_doc["companyName"],
                plan=plan,
                role=m["role"],
                memberLimit=org_doc["memberLimit"],
                taskLimit=org_doc["taskLimit"],
                vaultLimit=vault_limit,
                isActive=(oid == active_org_id),
            )
        )
    return items


@router.post("", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
async def create_workspace(
    payload: CreateWorkspaceRequest,
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    user_id = current_user["id"]
    company_name = payload.companyName.strip()
    now = datetime.now(timezone.utc)
    free_plan = PLAN_CONFIG["FREE"]

    org_doc = {
        "companyName": company_name,
        "ownerId": user_id,
        "plan": "FREE",
        "memberLimit": free_plan["memberLimit"],
        "taskLimit": free_plan["taskLimit"],
        "vaultLimit": free_plan["vaultLimit"],
        "createdAt": now,
    }
    org_result = await db.organizations.insert_one(org_doc)
    org_id = str(org_result.inserted_id)
    org_doc["_id"] = org_result.inserted_id

    await ensure_membership(db, user_id, org_id, "Owner")
    await log_audit_event(
        db,
        organization_id=org_id,
        actor_name=current_user["name"],
        actor_role="Owner",
        action="WORKSPACE_CREATED",
        details=f"Created workspace '{company_name}' on FREE plan",
    )

    user_doc = await db.users.find_one({"_id": ObjectId(user_id)})
    token = create_access_token(
        user_id=user_id,
        organization_id=org_id,
        role="Owner",
        email=current_user["email"],
    )

    return AuthResponse(
        access_token=token,
        user=serialize_user(user_doc, org_id, "Owner"),
        organization=serialize_organization(org_doc),
    )


@router.post("/switch/{org_id}", response_model=AuthResponse)
async def switch_workspace(
    org_id: str,
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    if not ObjectId.is_valid(org_id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid organizationId",
        )

    user_id = current_user["id"]
    membership = await db.memberships.find_one(
        {"userId": user_id, "organizationId": org_id}
    )
    if not membership:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "NOT_A_MEMBER",
                "message": "You do not belong to the requested workspace.",
            },
        )

    org_doc = await db.organizations.find_one({"_id": ObjectId(org_id)})
    if not org_doc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Workspace organization not found",
        )

    user_doc = await db.users.find_one({"_id": ObjectId(user_id)})
    role = membership["role"]
    token = create_access_token(
        user_id=user_id,
        organization_id=org_id,
        role=role,
        email=current_user["email"],
    )

    return AuthResponse(
        access_token=token,
        user=serialize_user(user_doc, org_id, role),
        organization=serialize_organization(org_doc),
    )
