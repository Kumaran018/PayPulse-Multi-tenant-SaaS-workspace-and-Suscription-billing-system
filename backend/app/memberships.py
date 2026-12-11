from typing import Any, Dict, List, Optional, Tuple
from bson import ObjectId
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.auth import ensure_membership


async def sync_legacy_org_memberships(
    db: AsyncIOMotorDatabase, organization_id: str
) -> None:
    """Backfill memberships for any pre-existing users tied to organizationId."""
    legacy_users = await db.users.find(
        {"organizationId": organization_id}
    ).to_list(length=200)
    for u in legacy_users:
        await ensure_membership(db, str(u["_id"]), organization_id, u["role"])


async def count_org_members(
    db: AsyncIOMotorDatabase, organization_id: str
) -> int:
    await sync_legacy_org_memberships(db, organization_id)
    return await db.memberships.count_documents({"organizationId": organization_id})


async def list_org_members(
    db: AsyncIOMotorDatabase, organization_id: str
) -> List[Tuple[Dict[str, Any], str]]:
    await sync_legacy_org_memberships(db, organization_id)
    memberships = await db.memberships.find(
        {"organizationId": organization_id}
    ).sort("createdAt", 1).to_list(length=200)

    results: List[Tuple[Dict[str, Any], str]] = []
    for m in memberships:
        uid = m["userId"]
        if not ObjectId.is_valid(uid):
            continue
        user_doc = await db.users.find_one({"_id": ObjectId(uid)})
        if user_doc:
            results.append((user_doc, m["role"]))
    return results


async def get_org_member(
    db: AsyncIOMotorDatabase, organization_id: str, member_id: str
) -> Optional[Tuple[Dict[str, Any], Dict[str, Any]]]:
    if not ObjectId.is_valid(member_id):
        return None
    await sync_legacy_org_memberships(db, organization_id)
    membership = await db.memberships.find_one(
        {"userId": member_id, "organizationId": organization_id}
    )
    if not membership:
        return None
    user_doc = await db.users.find_one({"_id": ObjectId(member_id)})
    if not user_doc:
        return None
    return user_doc, membership
