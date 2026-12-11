from datetime import datetime, timezone
from typing import Any, Dict, List

from fastapi import APIRouter, Depends, HTTPException, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.auth import get_current_user
from app.database import get_db
from app.memberships import get_org_member, list_org_members
from app.models import (
    DirectChatThreadResponse,
    DirectMessageCreateRequest,
    DirectMessageResponse,
)
from app.serializers import ensure_utc, serialize_direct_message

router = APIRouter(prefix="/api/messages", tags=["Direct Messages"])


def _conversation_key(user_a: str, user_b: str) -> str:
    first, second = sorted([user_a, user_b])
    return f"{first}:{second}"


async def _require_workspace_peer(
    db: AsyncIOMotorDatabase,
    organization_id: str,
    current_user_id: str,
    peer_id: str,
):
    if peer_id == current_user_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot open a direct message thread with yourself.",
        )
    peer = await get_org_member(db, organization_id, peer_id)
    if not peer:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Recipient is not an active member of this workspace.",
        )
    return peer


@router.get("/threads", response_model=List[DirectChatThreadResponse])
async def list_chat_threads(
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    org_id = current_user["organizationId"]
    uid = current_user["id"]

    members = await list_org_members(db, org_id)
    all_messages = (
        await db.direct_messages.find(
            {
                "organizationId": org_id,
                "$or": [{"senderId": uid}, {"recipientId": uid}],
            }
        )
        .sort("createdAt", -1)
        .to_list(length=1000)
    )

    latest_by_peer: Dict[str, Dict[str, Any]] = {}
    unread_by_peer: Dict[str, int] = {}

    for msg in all_messages:
        peer_id = (
            msg["recipientId"] if msg["senderId"] == uid else msg["senderId"]
        )
        if peer_id not in latest_by_peer:
            latest_by_peer[peer_id] = msg
        if msg["recipientId"] == uid and uid not in (msg.get("readBy") or []):
            unread_by_peer[peer_id] = unread_by_peer.get(peer_id, 0) + 1

    threads: List[DirectChatThreadResponse] = []
    for user_doc, role in members:
        peer_id = str(user_doc["_id"])
        if peer_id == uid:
            continue
        last_msg = latest_by_peer.get(peer_id)
        threads.append(
            DirectChatThreadResponse(
                peerId=peer_id,
                peerName=user_doc["name"],
                peerEmail=user_doc["email"],
                peerRole=role,
                lastMessage=last_msg["content"] if last_msg else None,
                lastMessageAt=ensure_utc(last_msg["createdAt"]) if last_msg else None,
                lastSenderId=last_msg["senderId"] if last_msg else None,
                unreadCount=unread_by_peer.get(peer_id, 0),
            )
        )

    # Active conversations first (most recent on top), then alphabetically
    threads.sort(
        key=lambda t: (
            t.lastMessageAt is not None,
            t.lastMessageAt.isoformat() if t.lastMessageAt else "",
            t.peerName.lower(),
        ),
        reverse=True,
    )
    return threads


@router.get("/unread-count")
async def get_unread_message_count(
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    count = await db.direct_messages.count_documents(
        {
            "organizationId": current_user["organizationId"],
            "recipientId": current_user["id"],
            "readBy": {"$ne": current_user["id"]},
        }
    )
    return {"unreadCount": count}


@router.get("/{peer_id}", response_model=List[DirectMessageResponse])
async def get_conversation(
    peer_id: str,
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    org_id = current_user["organizationId"]
    uid = current_user["id"]
    await _require_workspace_peer(db, org_id, uid, peer_id)

    convo_key = _conversation_key(uid, peer_id)

    await db.direct_messages.update_many(
        {
            "organizationId": org_id,
            "conversationKey": convo_key,
            "recipientId": uid,
            "readBy": {"$ne": uid},
        },
        {"$addToSet": {"readBy": uid}},
    )

    docs = (
        await db.direct_messages.find(
            {
                "organizationId": org_id,
                "conversationKey": convo_key,
            }
        )
        .sort("createdAt", 1)
        .to_list(length=300)
    )
    return [serialize_direct_message(doc, uid) for doc in docs]


@router.post(
    "/{peer_id}",
    response_model=DirectMessageResponse,
    status_code=status.HTTP_201_CREATED,
)
async def send_direct_message(
    peer_id: str,
    body: DirectMessageCreateRequest,
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    org_id = current_user["organizationId"]
    uid = current_user["id"]
    peer_user, _ = await _require_workspace_peer(db, org_id, uid, peer_id)

    text = body.content.strip()
    if not text:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Message content cannot be empty.",
        )

    doc = {
        "organizationId": org_id,
        "conversationKey": _conversation_key(uid, peer_id),
        "senderId": uid,
        "senderName": current_user["name"],
        "senderRole": current_user["role"],
        "recipientId": peer_id,
        "recipientName": peer_user["name"],
        "content": text,
        "readBy": [uid],
        "createdAt": datetime.now(timezone.utc),
    }
    res = await db.direct_messages.insert_one(doc)
    doc["_id"] = res.inserted_id
    return serialize_direct_message(doc, uid)
