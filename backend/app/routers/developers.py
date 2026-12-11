from datetime import datetime, timezone
import hashlib
import hmac
import json
import secrets
from typing import Any, Dict, List

from fastapi import APIRouter, Depends, HTTPException, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.audit import log_audit_event
from app.auth import get_current_user, parse_object_id, require_management
from app.database import get_db
from app.models import (
    ApiKeyCreateRequest,
    ApiKeyCreatedResponse,
    ApiKeyResponse,
    WebhookTestRequest,
    WebhookTestResponse,
)
from app.serializers import serialize_api_key

router = APIRouter(prefix="/api/developers", tags=["Developers & API"])


@router.get("/keys", response_model=List[ApiKeyResponse])
async def list_api_keys(
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    docs = (
        await db.api_keys.find({"organizationId": current_user["organizationId"]})
        .sort("createdAt", -1)
        .to_list(length=100)
    )
    return [serialize_api_key(doc) for doc in docs]


@router.post(
    "/keys",
    response_model=ApiKeyCreatedResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_api_key(
    body: ApiKeyCreateRequest,
    current_user: Dict[str, Any] = Depends(require_management),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    name = body.name.strip()
    if len(name) < 2:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="API key label must be at least 2 characters.",
        )

    raw_secret = f"pp_live_{secrets.token_urlsafe(24)}"
    masked_prefix = f"{raw_secret[:13]}••••{raw_secret[-4:]}"
    key_hash = hashlib.sha256(raw_secret.encode("utf-8")).hexdigest()
    now = datetime.now(timezone.utc)

    doc = {
        "organizationId": current_user["organizationId"],
        "name": name,
        "prefix": masked_prefix,
        "keyHash": key_hash,
        "scopes": body.scopes or ["tasks:read", "tasks:write", "webhooks:send"],
        "createdBy": current_user["name"],
        "createdAt": now,
        "lastUsedAt": None,
    }
    res = await db.api_keys.insert_one(doc)
    doc["_id"] = res.inserted_id

    await log_audit_event(
        db,
        organization_id=current_user["organizationId"],
        actor_name=current_user["name"],
        actor_role=current_user["role"],
        action="API_KEY_CREATED",
        details=f"Generated workspace API key '{name}' ({masked_prefix}).",
    )

    serialized = serialize_api_key(doc)
    return ApiKeyCreatedResponse(
        **serialized.model_dump(),
        secretKey=raw_secret,
    )


@router.delete("/keys/{key_id}")
async def revoke_api_key(
    key_id: str,
    current_user: Dict[str, Any] = Depends(require_management),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    oid = parse_object_id(key_id, "API key")
    org_id = current_user["organizationId"]
    existing = await db.api_keys.find_one({"_id": oid, "organizationId": org_id})
    if not existing:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="API key not found in your workspace.",
        )

    await db.api_keys.delete_one({"_id": oid, "organizationId": org_id})

    await log_audit_event(
        db,
        organization_id=org_id,
        actor_name=current_user["name"],
        actor_role=current_user["role"],
        action="API_KEY_REVOKED",
        details=f"Revoked API key '{existing['name']}' ({existing['prefix']}).",
    )
    return {"message": "API key revoked", "id": key_id}


@router.post("/webhooks/test", response_model=WebhookTestResponse)
async def send_test_webhook(
    body: WebhookTestRequest,
    current_user: Dict[str, Any] = Depends(require_management),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    """Simulate a signed workspace webhook event delivery with HTTP 200 OK JSON preview."""
    org_id = current_user["organizationId"]
    org_doc = current_user["organization"]
    now = datetime.now(timezone.utc)
    delivery_id = f"evt_{secrets.token_hex(8)}"

    payload = {
        "id": delivery_id,
        "event": body.event,
        "apiVersion": "2026-12-01",
        "createdAt": now.isoformat(),
        "organization": {
            "id": org_id,
            "companyName": org_doc.get("companyName"),
            "plan": org_doc.get("plan", "FREE"),
        },
        "actor": {
            "id": current_user["id"],
            "name": current_user["name"],
            "role": current_user["role"],
        },
        "data": {
            "sample": True,
            "message": f"Simulated {body.event} webhook from PayPulse Developers console.",
        },
    }

    digest = hmac.new(
        org_id.encode("utf-8"),
        json.dumps(payload, sort_keys=True).encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    signature = f"t={int(now.timestamp())},v1={digest[:32]}"

    await log_audit_event(
        db,
        organization_id=org_id,
        actor_name=current_user["name"],
        actor_role=current_user["role"],
        action="WEBHOOK_TESTED",
        details=f"Dispatched simulated '{body.event}' webhook to {body.targetUrl} (200 OK).",
    )

    return WebhookTestResponse(
        statusCode=200,
        statusText="OK",
        deliveryId=delivery_id,
        latencyMs=38,
        signature=signature,
        targetUrl=body.targetUrl,
        event=body.event,
        payload=payload,
        deliveredAt=now,
    )
