import logging
from typing import Optional
from urllib.parse import urlparse

from motor.motor_asyncio import (
    AsyncIOMotorClient,
    AsyncIOMotorDatabase,
    AsyncIOMotorGridFSBucket,
)

from app.config import get_settings

logger = logging.getLogger("paypulse.database")

_client: Optional[AsyncIOMotorClient] = None
_db: Optional[AsyncIOMotorDatabase] = None


def _extract_db_name(mongo_uri: str, fallback: str) -> str:
    parsed = urlparse(mongo_uri)
    path = (parsed.path or "").lstrip("/")
    if path:
        return path.split("/")[0]
    return fallback


def get_client() -> AsyncIOMotorClient:
    global _client
    if _client is None:
        settings = get_settings()
        _client = AsyncIOMotorClient(
            settings.MONGO_URI,
            serverSelectionTimeoutMS=5000,
        )
    return _client


def get_database() -> AsyncIOMotorDatabase:
    global _db
    if _db is None:
        settings = get_settings()
        db_name = _extract_db_name(settings.MONGO_URI, settings.MONGO_DB_NAME)
        _db = get_client()[db_name]
    return _db


async def get_db() -> AsyncIOMotorDatabase:
    return get_database()


def get_gridfs_bucket(
    db: Optional[AsyncIOMotorDatabase] = None,
) -> AsyncIOMotorGridFSBucket:
    """Return the MongoDB GridFS bucket used for workspace file transfers."""
    target_db = db if db is not None else get_database()
    return AsyncIOMotorGridFSBucket(target_db, bucket_name="transfers")


async def ensure_indexes() -> None:
    """Create MongoDB indexes for multi-tenant isolation, memberships, and uniqueness."""
    db = get_database()
    try:
        await db.users.create_index("email", unique=True)
        await db.users.create_index("organizationId")
        await db.memberships.create_index(
            [("userId", 1), ("organizationId", 1)], unique=True
        )
        await db.memberships.create_index("organizationId")
        await db.organizations.create_index("ownerId")
        await db.tasks.create_index([("organizationId", 1), ("createdAt", -1)])
        await db.invoices.create_index([("organizationId", 1), ("createdAt", -1)])
        await db.invoices.create_index("invoiceNumber", unique=True)
        await db.invoices.create_index([("organizationId", 1), ("idempotencyKey", 1)])
        await db.payment_orders.create_index(
            [("organizationId", 1), ("orderId", 1)], unique=True
        )
        await db.payment_orders.create_index(
            [("organizationId", 1), ("idempotencyKey", 1)]
        )
        await db.invoices.create_index("utrNumber", unique=True, sparse=True)
        await db.audit_logs.create_index([("organizationId", 1), ("timestamp", -1)])
        await db.vault_notes.create_index([("organizationId", 1), ("createdAt", -1)])
        await db.invites.create_index("token", unique=True)
        await db.invites.create_index([("organizationId", 1), ("createdAt", -1)])
        await db.custom_roles.create_index(
            [("organizationId", 1), ("name", 1)], unique=True
        )
        await db.direct_messages.create_index(
            [("organizationId", 1), ("conversationKey", 1), ("createdAt", 1)]
        )
        await db.direct_messages.create_index(
            [("organizationId", 1), ("recipientId", 1), ("createdAt", -1)]
        )
        await db.api_keys.create_index([("organizationId", 1), ("createdAt", -1)])
        await db.file_transfers.create_index([("organizationId", 1), ("createdAt", -1)])

        # Sync existing organizations to updated FREE (10 seats) and PRO (30 seats) quotas
        await db.organizations.update_many(
            {"plan": "FREE", "memberLimit": {"$lt": 10}},
            {"$set": {"memberLimit": 10, "taskLimit": 25, "vaultLimit": 5}},
        )
        await db.organizations.update_many(
            {"plan": "PRO", "memberLimit": {"$lt": 30}},
            {"$set": {"memberLimit": 30, "taskLimit": 150, "vaultLimit": 50}},
        )
    except Exception as exc:
        logger.warning("Could not ensure MongoDB indexes on startup: %s", exc)


async def close_database() -> None:
    global _client, _db
    if _client is not None:
        _client.close()
        _client = None
        _db = None
