from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, Query
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.auth import get_current_user
from app.database import get_db
from app.models import AuditLogResponse
from app.serializers import serialize_audit_log

router = APIRouter(prefix="/api/audit-logs", tags=["Audit Logs"])


@router.get("", response_model=List[AuditLogResponse])
async def list_audit_logs(
    action: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    query: Dict[str, Any] = {"organizationId": current_user["organizationId"]}
    if action and action != "ALL":
        query["action"] = action

    cursor = db.audit_logs.find(query).sort("timestamp", -1)
    docs = await cursor.to_list(length=300)

    if search:
        q = search.strip().lower()
        docs = [
            d
            for d in docs
            if q in d.get("details", "").lower()
            or q in d.get("actorName", "").lower()
            or q in d.get("action", "").lower()
        ]

    return [serialize_audit_log(doc) for doc in docs]
