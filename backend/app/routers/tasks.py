import csv
import io
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.audit import log_audit_event
from app.auth import (
    get_current_user,
    parse_object_id,
    require_management,
)
from app.database import get_db
from app.memberships import get_org_member, list_org_members
from app.models import (
    TaskCreateRequest,
    TaskResponse,
    TaskStatusType,
    TaskUpdateRequest,
)
from app.serializers import serialize_task

router = APIRouter(prefix="/api/tasks", tags=["Tasks"])


async def _resolve_assignee(
    db: AsyncIOMotorDatabase,
    organization_id: str,
    user_id: Optional[str],
) -> Optional[Dict[str, str]]:
    if not user_id:
        return None
    parse_object_id(user_id, label="assignee userId")
    found = await get_org_member(db, organization_id, user_id)
    if not found:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Assigned user was not found in this organization",
        )
    member_doc, membership = found
    return {
        "userId": str(member_doc["_id"]),
        "name": member_doc["name"],
        "role": membership.get("role", member_doc.get("role", "Member")),
    }


async def _org_role_lookup(
    db: AsyncIOMotorDatabase, organization_id: str
) -> Dict[str, str]:
    members = await list_org_members(db, organization_id)
    return {str(doc["_id"]): role for doc, role in members}


@router.get("", response_model=List[TaskResponse])
async def list_tasks(
    status_filter: Optional[TaskStatusType] = Query(default=None, alias="status"),
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    org_id = current_user["organizationId"]
    query: Dict[str, Any] = {"organizationId": org_id}
    if status_filter:
        query["status"] = status_filter

    cursor = db.tasks.find(query).sort("createdAt", -1)
    docs = await cursor.to_list(length=500)
    role_lookup = await _org_role_lookup(db, org_id)
    return [serialize_task(doc, role_lookup) for doc in docs]


@router.get("/export/csv")
async def export_tasks_csv(
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    org_id = current_user["organizationId"]
    org_doc = current_user["organization"]

    if org_doc.get("plan", "FREE") == "FREE":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "PRO_FEATURE_REQUIRED",
                "message": "CSV Export is available on paid plans (PRO, BUSINESS, ENTERPRISE). Upgrade your plan to export workspace tasks.",
            },
        )

    docs = await db.tasks.find({"organizationId": org_id}).sort(
        "createdAt", -1
    ).to_list(length=1000)

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(
        ["Task ID", "Title", "Description", "Status", "Assigned To", "Private Notes", "Created At"]
    )
    for doc in docs:
        assigned = doc.get("assignedTo") or {}
        created_at = doc.get("createdAt")
        writer.writerow(
            [
                str(doc["_id"]),
                doc.get("title", ""),
                doc.get("description", ""),
                doc.get("status", "Todo"),
                assigned.get("name", "Unassigned"),
                doc.get("privateNotes", ""),
                created_at.isoformat() if created_at else "",
            ]
        )

    output.seek(0)
    filename = f"paypulse-tasks-{org_doc['companyName'].lower().replace(' ', '-')}.csv"
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post("", response_model=TaskResponse, status_code=status.HTTP_201_CREATED)
async def create_task(
    payload: TaskCreateRequest,
    current_user: Dict[str, Any] = Depends(require_management),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    org_id = current_user["organizationId"]
    org_doc = current_user["organization"]

    task_count = await db.tasks.count_documents({"organizationId": org_id})
    task_limit = org_doc["taskLimit"]
    if task_limit != -1 and task_count >= task_limit:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "PLAN_LIMIT_REACHED",
                "message": (
                    f"Task limit reached ({task_count}/{task_limit}) on the "
                    f"{org_doc['plan']} plan. Upgrade your plan for more tasks."
                ),
            },
        )

    raw_assignee_id = (
        payload.assignedTo
        if payload.assignedTo is not None
        else payload.assignedToUserId
    )
    assigned_to = await _resolve_assignee(db, org_id, raw_assignee_id)

    task_doc = {
        "organizationId": org_id,
        "title": payload.title.strip(),
        "description": payload.description.strip(),
        "privateNotes": payload.privateNotes.strip(),
        "assignedTo": assigned_to,
        "status": payload.status,
        "createdAt": datetime.now(timezone.utc),
    }
    result = await db.tasks.insert_one(task_doc)
    task_doc["_id"] = result.inserted_id

    await log_audit_event(
        db,
        organization_id=org_id,
        actor_name=current_user["name"],
        actor_role=current_user["role"],
        action="TASK_CREATED",
        details=f"Created task '{task_doc['title']}' ({task_doc['status']})",
    )

    if assigned_to:
        await log_audit_event(
            db,
            organization_id=org_id,
            actor_name=current_user["name"],
            actor_role=current_user["role"],
            action="TASK_ASSIGNED",
            details=(
                f"Assigned task '{task_doc['title']}' to "
                f"{assigned_to['name']} ({assigned_to['role']})"
            ),
        )

    return serialize_task(task_doc)


@router.patch("/{task_id}", response_model=TaskResponse)
async def update_task(
    task_id: str,
    payload: TaskUpdateRequest,
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    org_id = current_user["organizationId"]
    task_oid = parse_object_id(task_id, label="taskId")

    existing_task = await db.tasks.find_one(
        {"_id": task_oid, "organizationId": org_id}
    )
    if not existing_task:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Task not found in this workspace",
        )

    role = current_user["role"]
    updates: Dict[str, Any] = {}
    has_assignee_change = (
        "assignedTo" in payload.model_fields_set
        or "assignedToUserId" in payload.model_fields_set
    )

    if not current_user.get("isManagement"):
        disallowed = (
            payload.title is not None
            or payload.description is not None
            or payload.privateNotes is not None
            or has_assignee_change
        )
        if disallowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={
                    "code": "FORBIDDEN_ROLE",
                    "message": "Members can only update task status. Contact an Admin or Owner to edit or assign tasks.",
                },
            )
        if payload.status is not None:
            updates["status"] = payload.status
    else:
        if payload.title is not None:
            updates["title"] = payload.title.strip()
        if payload.description is not None:
            updates["description"] = payload.description.strip()
        if payload.privateNotes is not None:
            updates["privateNotes"] = payload.privateNotes.strip()
        if payload.status is not None:
            updates["status"] = payload.status
        if has_assignee_change:
            raw_assignee = (
                payload.assignedTo
                if "assignedTo" in payload.model_fields_set
                else payload.assignedToUserId
            )
            if not raw_assignee:
                updates["assignedTo"] = None
            else:
                updates["assignedTo"] = await _resolve_assignee(
                    db, org_id, raw_assignee
                )

    prev_assignee = existing_task.get("assignedTo") or {}
    if updates:
        await db.tasks.update_one(
            {"_id": task_oid, "organizationId": org_id},
            {"$set": updates},
        )
        existing_task = await db.tasks.find_one(
            {"_id": task_oid, "organizationId": org_id}
        )
        changed_fields = ", ".join(updates.keys())
        await log_audit_event(
            db,
            organization_id=org_id,
            actor_name=current_user["name"],
            actor_role=role,
            action="TASK_UPDATED",
            details=f"Updated task '{existing_task['title']}' ({changed_fields})",
        )

        if "assignedTo" in updates:
            new_assignee = updates["assignedTo"]
            prev_uid = prev_assignee.get("userId")
            new_uid = new_assignee.get("userId") if new_assignee else None
            if prev_uid != new_uid:
                if new_assignee:
                    assign_detail = (
                        f"Assigned task '{existing_task['title']}' to "
                        f"{new_assignee['name']} ({new_assignee['role']})"
                    )
                else:
                    assign_detail = f"Unassigned task '{existing_task['title']}'"
                await log_audit_event(
                    db,
                    organization_id=org_id,
                    actor_name=current_user["name"],
                    actor_role=role,
                    action="TASK_ASSIGNED",
                    details=assign_detail,
                )

    role_lookup = await _org_role_lookup(db, org_id)
    return serialize_task(existing_task, role_lookup)


@router.delete("/{task_id}", status_code=status.HTTP_200_OK)
async def delete_task(
    task_id: str,
    current_user: Dict[str, Any] = Depends(require_management),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    org_id = current_user["organizationId"]
    task_oid = parse_object_id(task_id, label="taskId")

    existing_task = await db.tasks.find_one(
        {"_id": task_oid, "organizationId": org_id}
    )
    if not existing_task:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Task not found in this workspace",
        )

    await db.tasks.delete_one({"_id": task_oid, "organizationId": org_id})
    await log_audit_event(
        db,
        organization_id=org_id,
        actor_name=current_user["name"],
        actor_role=current_user["role"],
        action="TASK_DELETED",
        details=f"Deleted task '{existing_task['title']}'",
    )

    return {"message": "Task deleted", "id": task_id}
