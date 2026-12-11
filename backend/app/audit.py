from datetime import datetime, timezone
from motor.motor_asyncio import AsyncIOMotorDatabase


async def log_audit_event(
    db: AsyncIOMotorDatabase,
    organization_id: str,
    actor_name: str,
    actor_role: str,
    action: str,
    details: str,
) -> None:
    """Append an immutable workspace audit log event."""
    await db.audit_logs.insert_one(
        {
            "organizationId": organization_id,
            "actorName": actor_name,
            "actorRole": actor_role,
            "action": action,
            "details": details,
            "timestamp": datetime.now(timezone.utc),
        }
    )
