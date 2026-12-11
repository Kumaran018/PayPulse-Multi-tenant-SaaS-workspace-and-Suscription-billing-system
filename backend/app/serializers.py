from datetime import datetime, timezone
from typing import Any, Dict, Optional

from app.models import (
    ApiKeyResponse,
    AuditLogResponse,
    CustomRoleResponse,
    DirectMessageResponse,
    InviteResponse,
    InvoiceResponse,
    OrganizationProfile,
    PLAN_CONFIG,
    TaskAssignee,
    TaskResponse,
    TeamMemberResponse,
    UserProfile,
    VaultNoteResponse,
)


def ensure_utc(dt: Optional[Any]) -> Optional[datetime]:
    if dt is None:
        return None
    if isinstance(dt, str):
        dt = datetime.fromisoformat(dt.replace("Z", "+00:00"))
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def serialize_user(
    doc: Dict[str, Any],
    organization_id: Optional[str] = None,
    role: Optional[str] = None,
) -> UserProfile:
    return UserProfile(
        id=str(doc["_id"]),
        name=doc["name"],
        email=doc["email"],
        organizationId=organization_id or doc["organizationId"],
        role=role or doc["role"],
    )


def serialize_team_member(
    doc: Dict[str, Any],
    organization_id: str,
    role: str,
) -> TeamMemberResponse:
    return TeamMemberResponse(
        id=str(doc["_id"]),
        name=doc["name"],
        email=doc["email"],
        organizationId=organization_id,
        role=role,
    )


def serialize_organization(doc: Dict[str, Any]) -> OrganizationProfile:
    plan = doc.get("plan", "FREE")
    default_vault_limit = PLAN_CONFIG.get(plan, PLAN_CONFIG["FREE"])["vaultLimit"]
    return OrganizationProfile(
        id=str(doc["_id"]),
        companyName=doc["companyName"],
        ownerId=doc["ownerId"],
        plan=plan,
        memberLimit=doc["memberLimit"],
        taskLimit=doc["taskLimit"],
        vaultLimit=doc.get("vaultLimit", default_vault_limit),
    )


def serialize_task(
    doc: Dict[str, Any], role_lookup: Optional[Dict[str, str]] = None
) -> TaskResponse:
    assigned = doc.get("assignedTo")
    resolved_role = None
    if assigned:
        resolved_role = assigned.get("role") or (
            role_lookup.get(assigned["userId"]) if role_lookup else None
        )
    assignee = (
        TaskAssignee(
            userId=assigned["userId"],
            name=assigned["name"],
            role=resolved_role,
        )
        if assigned
        else None
    )
    return TaskResponse(
        id=str(doc["_id"]),
        organizationId=doc["organizationId"],
        title=doc["title"],
        description=doc.get("description", ""),
        privateNotes=doc.get("privateNotes", ""),
        assignedTo=assignee,
        assigneeName=assignee.name if assignee else None,
        assigneeRole=resolved_role,
        status=doc["status"],
        createdAt=ensure_utc(doc["createdAt"]),
    )


def serialize_invoice(doc: Dict[str, Any]) -> InvoiceResponse:
    amount = doc["amount"]
    default_sub = round(amount / 1.18, 2) if amount else 0.0
    default_tax = round(amount - default_sub, 2) if amount else 0.0
    return InvoiceResponse(
        id=str(doc["_id"]),
        organizationId=doc["organizationId"],
        invoiceNumber=doc["invoiceNumber"],
        planName=doc["planName"],
        amount=amount,
        subtotal=doc.get("subtotal", default_sub),
        taxRate=doc.get("taxRate", 18),
        taxAmount=doc.get("taxAmount", default_tax),
        status=doc["status"],
        createdAt=ensure_utc(doc["createdAt"]),
        companyName=doc.get("companyName"),
        description=doc.get("description"),
        idempotencyKey=doc.get("idempotencyKey"),
        orderId=doc.get("orderId"),
        paymentId=doc.get("paymentId"),
        utrNumber=doc.get("utrNumber"),
        paymentMethod=doc.get("paymentMethod"),
        paymentDetails=doc.get("paymentDetails"),
        gatewayMode=doc.get("gatewayMode"),
    )


def serialize_audit_log(doc: Dict[str, Any]) -> AuditLogResponse:
    return AuditLogResponse(
        id=str(doc["_id"]),
        organizationId=doc["organizationId"],
        actorName=doc["actorName"],
        actorRole=doc["actorRole"],
        action=doc["action"],
        details=doc["details"],
        timestamp=ensure_utc(doc["timestamp"]),
    )


def serialize_vault_note(doc: Dict[str, Any]) -> VaultNoteResponse:
    return VaultNoteResponse(
        id=str(doc["_id"]),
        organizationId=doc["organizationId"],
        title=doc["title"],
        content=doc["content"],
        visibility=doc["visibility"],
        createdBy=doc["createdBy"],
        createdAt=ensure_utc(doc["createdAt"]),
    )


def serialize_invite(
    doc: Dict[str, Any],
    *,
    invite_url: Optional[str] = None,
    email_sent: Optional[bool] = None,
    email_status: Optional[str] = None,
    email_message: Optional[str] = None,
) -> InviteResponse:
    return InviteResponse(
        id=str(doc["_id"]),
        organizationId=doc["organizationId"],
        companyName=doc["companyName"],
        email=doc["email"],
        role=doc["role"],
        token=doc["token"],
        status=doc["status"],
        invitedBy=doc["invitedBy"],
        createdAt=ensure_utc(doc["createdAt"]),
        inviteUrl=invite_url or doc.get("inviteUrl"),
        phone=doc.get("phone"),
        emailSent=doc.get("emailSent", False) if email_sent is None else email_sent,
        emailStatus=email_status or doc.get("emailStatus", "not_sent"),
        emailMessage=email_message if email_message is not None else doc.get("emailMessage"),
    )


def serialize_custom_role(doc: Dict[str, Any]) -> CustomRoleResponse:
    return CustomRoleResponse(
        id=str(doc["_id"]),
        organizationId=doc["organizationId"],
        name=doc["name"],
        accessLevel=doc["accessLevel"],
        description=doc.get("description", ""),
        createdAt=ensure_utc(doc["createdAt"]),
    )


def serialize_direct_message(
    doc: Dict[str, Any], viewer_id: Optional[str] = None
) -> DirectMessageResponse:
    read_by = doc.get("readBy") or []
    is_read = bool(viewer_id and viewer_id in read_by) or (
        doc.get("recipientId") in read_by
    )
    return DirectMessageResponse(
        id=str(doc["_id"]),
        organizationId=doc["organizationId"],
        senderId=doc["senderId"],
        senderName=doc["senderName"],
        senderRole=doc.get("senderRole", "Member"),
        recipientId=doc["recipientId"],
        recipientName=doc["recipientName"],
        content=doc["content"],
        isRead=is_read,
        createdAt=ensure_utc(doc["createdAt"]),
    )


def serialize_api_key(doc: Dict[str, Any]) -> ApiKeyResponse:
    return ApiKeyResponse(
        id=str(doc["_id"]),
        organizationId=doc["organizationId"],
        name=doc["name"],
        prefix=doc["prefix"],
        scopes=doc.get("scopes", ["tasks:read", "tasks:write"]),
        createdBy=doc["createdBy"],
        createdAt=ensure_utc(doc["createdAt"]),
        lastUsedAt=ensure_utc(doc.get("lastUsedAt")),
    )
