from datetime import datetime, timezone
from typing import Any, Dict, List

from fastapi import APIRouter, Depends, HTTPException, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.audit import log_audit_event
from app.auth import (
    get_current_user,
    parse_object_id,
    require_roles,
)
from app.database import get_db
from app.models import PLAN_CONFIG, VaultNoteCreateRequest, VaultNoteResponse
from app.serializers import serialize_vault_note

router = APIRouter(prefix="/api/vault", tags=["Private Vault"])


@router.get("", response_model=List[VaultNoteResponse])
async def list_vault_notes(
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    query: Dict[str, Any] = {"organizationId": current_user["organizationId"]}
    # Strict Owner-only visibility enforcement: members only see ALL_MEMBERS notes
    if current_user.get("role") != "Owner":
        query["visibility"] = "ALL_MEMBERS"

    cursor = db.vault_notes.find(query).sort("createdAt", -1)
    docs = await cursor.to_list(length=200)
    return [serialize_vault_note(doc) for doc in docs]


@router.post("", response_model=VaultNoteResponse, status_code=status.HTTP_201_CREATED)
async def create_vault_note(
    payload: VaultNoteCreateRequest,
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    org_id = current_user["organizationId"]
    org_doc = current_user["organization"]
    role = current_user["role"]

    if role != "Owner" and payload.visibility == "ADMIN_ONLY":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "FORBIDDEN_ROLE",
                "message": "Only the Workspace Owner can create ADMIN_ONLY vault notes.",
            },
        )

    plan = org_doc.get("plan", "FREE")
    vault_limit = org_doc.get(
        "vaultLimit", PLAN_CONFIG.get(plan, PLAN_CONFIG["FREE"])["vaultLimit"]
    )
    vault_count = await db.vault_notes.count_documents({"organizationId": org_id})
    if vault_limit != -1 and vault_count >= vault_limit:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "PLAN_LIMIT_REACHED",
                "message": (
                    f"Vault note limit reached ({vault_count}/{vault_limit}) on the "
                    f"{plan} plan. Upgrade your plan for more vault notes."
                ),
            },
        )

    note_doc = {
        "organizationId": org_id,
        "title": payload.title.strip(),
        "content": payload.content.strip(),
        "visibility": payload.visibility,
        "createdBy": current_user["name"],
        "createdAt": datetime.now(timezone.utc),
    }
    result = await db.vault_notes.insert_one(note_doc)
    note_doc["_id"] = result.inserted_id

    await log_audit_event(
        db,
        organization_id=org_id,
        actor_name=current_user["name"],
        actor_role=role,
        action="VAULT_NOTE_CREATED",
        details=f"Added vault note '{note_doc['title']}' ({note_doc['visibility']})",
    )

    return serialize_vault_note(note_doc)


@router.delete("/{note_id}", status_code=status.HTTP_200_OK)
async def delete_vault_note(
    note_id: str,
    current_user: Dict[str, Any] = Depends(require_roles("Owner")),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    org_id = current_user["organizationId"]
    note_oid = parse_object_id(note_id, label="noteId")
    result = await db.vault_notes.delete_one(
        {"_id": note_oid, "organizationId": org_id}
    )
    if result.deleted_count == 0:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Vault note not found in this workspace",
        )
    return {"message": "Vault note deleted", "id": note_id}
