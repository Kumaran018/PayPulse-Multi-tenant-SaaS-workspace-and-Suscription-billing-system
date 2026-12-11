from datetime import datetime, timedelta, timezone
import io
from typing import Any, Dict, List
import uuid
import zipfile

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.audit import log_audit_event
from app.auth import get_current_user, require_management
from app.database import get_db, get_gridfs_bucket
from app.memberships import count_org_members, list_org_members
from app.models import PLAN_CONFIG, SeedDemoResponse, WorkspaceResponse
from app.serializers import serialize_organization

router = APIRouter(prefix="/api/workspace", tags=["Workspace"])


def _build_valid_ooxml_bytes(root_xml_path: str, inner_xml: str) -> bytes:
    """Create a valid minimal Office Open XML (.xlsx/.docx) zip payload for demo seeding."""
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr(
            "[Content_Types].xml",
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            '<Default Extension="xml" ContentType="application/xml"/>'
            "</Types>",
        )
        zf.writestr(root_xml_path, inner_xml)
    return buf.getvalue()


@router.get("", response_model=WorkspaceResponse)
async def get_workspace(
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    org_id = current_user["organizationId"]
    org_doc = current_user["organization"]
    plan = org_doc.get("plan", "FREE")
    vault_limit = org_doc.get(
        "vaultLimit", PLAN_CONFIG.get(plan, PLAN_CONFIG["FREE"])["vaultLimit"]
    )

    member_count = await count_org_members(db, org_id)
    task_count = await db.tasks.count_documents({"organizationId": org_id})
    vault_count = await db.vault_notes.count_documents({"organizationId": org_id})

    return WorkspaceResponse(
        organization=serialize_organization(org_doc),
        memberCount=member_count,
        memberLimit=org_doc["memberLimit"],
        taskCount=task_count,
        taskLimit=org_doc["taskLimit"],
        vaultCount=vault_count,
        vaultLimit=vault_limit,
    )


@router.post("/seed-demo", response_model=SeedDemoResponse)
async def seed_demo_data(
    current_user: Dict[str, Any] = Depends(require_management),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    """Populate realistic enterprise tasks, vault notes, GridFS transfers, and audit logs."""
    org_id = current_user["organizationId"]
    org_doc = current_user["organization"]
    plan = org_doc.get("plan", "FREE")
    task_limit = org_doc.get(
        "taskLimit", PLAN_CONFIG.get(plan, PLAN_CONFIG["FREE"])["taskLimit"]
    )
    vault_limit = org_doc.get(
        "vaultLimit", PLAN_CONFIG.get(plan, PLAN_CONFIG["FREE"])["vaultLimit"]
    )

    existing_tasks = await db.tasks.count_documents({"organizationId": org_id})
    existing_vault = await db.vault_notes.count_documents({"organizationId": org_id})
    existing_transfers = await db.file_transfers.count_documents(
        {"organizationId": org_id}
    )

    available_tasks = (
        6 if task_limit < 0 else max(0, min(6, task_limit - existing_tasks))
    )
    available_vault = (
        2 if vault_limit < 0 else max(0, min(2, vault_limit - existing_vault))
    )
    available_transfers = max(0, 2 - existing_transfers)

    if available_tasks == 0 and available_vault == 0 and available_transfers == 0:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "PLAN_LIMIT_REACHED",
                "message": (
                    f"Workspace has already reached its {plan} plan quota for tasks "
                    f"({existing_tasks}/{task_limit}) and vault notes ({existing_vault}/{vault_limit}). "
                    "Upgrade your plan or clear items to load more demo records."
                ),
            },
        )

    members = await list_org_members(db, org_id)
    assignees: List[Dict[str, str]] = [
        {"userId": str(doc["_id"]), "name": doc["name"], "role": role}
        for doc, role in members
    ]
    if not assignees:
        assignees = [
            {
                "userId": current_user["id"],
                "name": current_user["name"],
                "role": current_user["role"],
            }
        ]

    def _pick_assignee_for_role(preferred_role: str, fallback_idx: int) -> Dict[str, str]:
        for member in assignees:
            if member["role"].lower() == preferred_role.lower():
                return member
        return assignees[fallback_idx % len(assignees)]

    now = datetime.now(timezone.utc)
    demo_tasks = [
        {
            "title": "Q4 Revenue Reconciliation & GST Workbook",
            "description": "Audit monthly 18% GST tax invoices against UPI UTR settlements and close Q4 ledger.",
            "privateNotes": "Chartered Accountant sign-off archived in Finance folder.",
            "preferredRole": "Finance Manager",
            "status": "Done",
            "daysAgo": 5,
        },
        {
            "title": "Enterprise SLA & SOC2 Compliance Matrix",
            "description": "Verify tenant data isolation boundaries and publish updated 99.95% SLA addendum.",
            "privateNotes": "Approved for Fortune-500 procurement review.",
            "preferredRole": "Owner",
            "status": "Done",
            "daysAgo": 4,
        },
        {
            "title": "Cohort Seat Utilization & Churn Telemetry",
            "description": "Analyze active vs. provisioned seats across departments and prepare executive insights.",
            "privateNotes": "Highlight teams above 85% seat threshold.",
            "preferredRole": "Analyst",
            "status": "In Progress",
            "daysAgo": 3,
        },
        {
            "title": "Engineering Onboarding & RBAC Playbook",
            "description": "Standardize invite-link onboarding, role permissions, and directory handoffs for new hires.",
            "privateNotes": "Sync new role templates with department leads.",
            "preferredRole": "HR Executive",
            "status": "In Progress",
            "daysAgo": 2,
        },
        {
            "title": "Direct UPI & Razorpay Checkout Rollout",
            "description": "Verify scannable QR deep-link flow, UTR verification, and webhook replay protection.",
            "privateNotes": "Test 12-digit UTR deduplication before release.",
            "preferredRole": "Product Manager",
            "status": "Todo",
            "daysAgo": 1,
        },
        {
            "title": "Scoped API Token Rotation & Audit Policy",
            "description": "Enforce 90-day key rotation for pp_live workspace tokens and monitor webhook deliveries.",
            "privateNotes": "Notify admins 7 days prior to expiry.",
            "preferredRole": "Owner",
            "status": "Todo",
            "daysAgo": 0,
        },
    ]

    tasks_created = 0
    for idx, tpl in enumerate(demo_tasks[:available_tasks]):
        assignee = _pick_assignee_for_role(tpl["preferredRole"], idx)
        created_at = now - timedelta(days=tpl["daysAgo"], hours=(idx * 2) % 12)
        task_doc = {
            "organizationId": org_id,
            "title": tpl["title"],
            "description": tpl["description"],
            "privateNotes": tpl["privateNotes"],
            "assignedTo": assignee,
            "status": tpl["status"],
            "createdAt": created_at,
        }
        await db.tasks.insert_one(task_doc)
        tasks_created += 1

    demo_vault_notes = [
        {
            "title": "Production Razorpay Webhook Signing Secret",
            "content": "whsec_paypulse_demo_9f8a7c6b5d4e3f2a1b0c (Rotate quarterly via Developers & API)",
            "visibility": "ADMIN_ONLY",
        },
        {
            "title": "Engineering Staging VPN & Release Runbook",
            "content": "Endpoint: bastion.paypulse.internal:2222 | Auth: Workspace SSO + MFA required",
            "visibility": "ALL_MEMBERS",
        },
    ]

    vault_created = 0
    for tpl in demo_vault_notes[:available_vault]:
        note_doc = {
            "organizationId": org_id,
            "title": tpl["title"],
            "content": tpl["content"],
            "visibility": tpl["visibility"],
            "createdBy": current_user["name"],
            "createdAt": now,
        }
        await db.vault_notes.insert_one(note_doc)
        vault_created += 1

    demo_transfers = [
        {
            "title": "Q4 Revenue Reconciliation & GST Workbook",
            "message": "Consolidated revenue reconciliation sheet with 18% GST tax summary for finance review.",
            "preferredRole": "Finance Manager",
            "filename": "Q4-Revenue-Reconciliation-GST-Workbook.xlsx",
            "ext": ".xlsx",
            "formatCategory": "EXCEL",
            "mimeType": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            "payload": _build_valid_ooxml_bytes(
                "xl/workbook.xml",
                '<?xml version="1.0" encoding="UTF-8"?><workbook><sheets><sheet name="Q4 GST Summary" sheetId="1"/></sheets></workbook>',
            ),
        },
        {
            "title": "Enterprise Security & Onboarding Playbook",
            "message": "Updated workspace security policy, RBAC matrix, and engineering onboarding guide.",
            "preferredRole": "HR Executive",
            "filename": "Enterprise-Security-Onboarding-Playbook.docx",
            "ext": ".docx",
            "formatCategory": "WORD",
            "mimeType": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            "payload": _build_valid_ooxml_bytes(
                "word/document.xml",
                '<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>PayPulse Enterprise Onboarding &amp; Security Playbook</w:t></w:r></w:p></w:body></w:document>',
            ),
        },
    ]

    transfers_created = 0
    if available_transfers > 0:
        bucket = get_gridfs_bucket(db)
        for idx, tpl in enumerate(demo_transfers[:available_transfers]):
            target_member = _pick_assignee_for_role(tpl["preferredRole"], idx)
            is_broadcast = target_member["userId"] == current_user["id"]
            transfer_oid = ObjectId()
            file_id = uuid.uuid4().hex[:16]
            grid_id = await bucket.upload_from_stream(
                tpl["filename"],
                tpl["payload"],
                metadata={
                    "organizationId": org_id,
                    "transferId": str(transfer_oid),
                    "fileId": file_id,
                    "mimeType": tpl["mimeType"],
                },
            )
            transfer_doc = {
                "_id": transfer_oid,
                "organizationId": org_id,
                "title": tpl["title"],
                "message": tpl["message"],
                "senderId": current_user["id"],
                "senderName": current_user["name"],
                "senderRole": current_user["role"],
                "recipientId": None if is_broadcast else target_member["userId"],
                "recipientIds": [] if is_broadcast else [target_member["userId"]],
                "recipientName": (
                    "All Workspace Members" if is_broadcast else target_member["name"]
                ),
                "recipientRole": None if is_broadcast else target_member["role"],
                "isBroadcast": is_broadcast,
                "seenBy": [current_user["id"]],
                "totalSizeBytes": len(tpl["payload"]),
                "files": [
                    {
                        "id": file_id,
                        "originalName": tpl["filename"],
                        "extension": tpl["ext"],
                        "formatCategory": tpl["formatCategory"],
                        "mimeType": tpl["mimeType"],
                        "sizeBytes": len(tpl["payload"]),
                        "gridfsId": str(grid_id),
                    }
                ],
                "createdAt": now - timedelta(hours=idx + 1),
            }
            await db.file_transfers.insert_one(transfer_doc)
            transfers_created += 1

    await log_audit_event(
        db,
        organization_id=org_id,
        actor_name=current_user["name"],
        actor_role=current_user["role"],
        action="DEMO_DATA_SEEDED",
        details=(
            f"Loaded {tasks_created} sample task(s), {vault_created} vault note(s), "
            f"and {transfers_created} GridFS file transfer(s)."
        ),
    )

    return SeedDemoResponse(
        message=(
            f"Seeded {tasks_created} task(s), {vault_created} vault note(s), "
            f"and {transfers_created} file transfer(s)."
        ),
        tasksCreated=tasks_created,
        vaultNotesCreated=vault_created,
        transfersCreated=transfers_created,
    )
