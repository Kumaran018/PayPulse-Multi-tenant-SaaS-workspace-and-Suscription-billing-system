import io
import json
import mimetypes
import re
import shutil
import uuid
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional
from urllib.parse import quote

from bson import ObjectId
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from fastapi.responses import FileResponse, Response, StreamingResponse
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.audit import log_audit_event
from app.auth import get_current_user, parse_object_id
from app.database import get_db, get_gridfs_bucket
from app.memberships import get_org_member
from app.models import TransferFileItem, TransferResponse
from app.serializers import ensure_utc

router = APIRouter(prefix="/api/transfers", tags=["File Transfers"])

UPLOAD_ROOT = Path(__file__).resolve().parents[2] / "uploads"

# Explicit Microsoft Office, document, archive, and universal MIME mappings
OFFICE_AND_UNIVERSAL_MIME_MAP: Dict[str, str] = {
    ".doc": "application/msword",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".docm": "application/vnd.ms-word.document.macroEnabled.12",
    ".dotx": "application/vnd.openxmlformats-officedocument.wordprocessingml.template",
    ".xls": "application/vnd.ms-excel",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".xlsm": "application/vnd.ms-excel.sheet.macroEnabled.12",
    ".xlsb": "application/vnd.ms-excel.sheet.binary.macroEnabled.12",
    ".csv": "text/csv",
    ".ppt": "application/vnd.ms-powerpoint",
    ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ".pptm": "application/vnd.ms-powerpoint.presentation.macroEnabled.12",
    ".pdf": "application/pdf",
    ".zip": "application/zip",
    ".rar": "application/vnd.rar",
    ".7z": "application/x-7z-compressed",
    ".tar": "application/x-tar",
    ".gz": "application/gzip",
    ".txt": "text/plain",
    ".md": "text/markdown",
    ".json": "application/json",
    ".xml": "application/xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".svg": "image/svg+xml",
    ".mp4": "video/mp4",
    ".mov": "video/quicktime",
    ".webm": "video/webm",
    ".mkv": "video/x-matroska",
    ".mp3": "audio/mpeg",
    ".wav": "audio/wav",
}

WORD_EXTENSIONS = {".doc", ".docx", ".docm", ".dotx"}
EXCEL_EXTENSIONS = {".xls", ".xlsx", ".xlsm", ".xlsb", ".csv"}
PPT_EXTENSIONS = {".ppt", ".pptx", ".pptm"}
PDF_EXTENSIONS = {".pdf"}
ZIP_EXTENSIONS = {".zip", ".rar", ".7z", ".tar", ".gz"}


def _sanitize_original_filename(raw_name: Optional[str]) -> str:
    candidate = (raw_name or "untitled").replace("\\", "/").split("/")[-1]
    candidate = re.sub(r"[\x00-\x1f<>:\"/\\|?*]", "_", candidate).strip()
    return candidate or "untitled"


def _resolve_mime_type(filename: str, uploaded_content_type: Optional[str]) -> str:
    ext = Path(filename).suffix.lower()
    if ext in OFFICE_AND_UNIVERSAL_MIME_MAP:
        return OFFICE_AND_UNIVERSAL_MIME_MAP[ext]
    guessed, _ = mimetypes.guess_type(filename)
    if guessed:
        return guessed
    if uploaded_content_type and uploaded_content_type.strip():
        return uploaded_content_type.strip()
    return "application/octet-stream"


def _resolve_format_category(ext: str, mime_type: str) -> str:
    ext_low = ext.lower()
    mime_low = mime_type.lower()
    if ext_low in WORD_EXTENSIONS or "msword" in mime_low or "wordprocessingml" in mime_low:
        return "WORD"
    if ext_low in EXCEL_EXTENSIONS or "ms-excel" in mime_low or "spreadsheetml" in mime_low:
        return "EXCEL"
    if ext_low in PPT_EXTENSIONS or "ms-powerpoint" in mime_low or "presentationml" in mime_low:
        return "PPT"
    if ext_low in PDF_EXTENSIONS or mime_low == "application/pdf":
        return "PDF"
    if ext_low in ZIP_EXTENSIONS or "zip" in mime_low or "rar" in mime_low:
        return "ZIP"
    return "FILE"


def _content_disposition_attachment(filename: str) -> str:
    ascii_fallback = (
        re.sub(r"[^\x20-\x7E]", "_", filename).replace('"', "'") or "download"
    )
    utf8_encoded = quote(filename, safe="")
    return f'attachment; filename="{ascii_fallback}"; filename*=UTF-8\'\'{utf8_encoded}'


def _serialize_transfer(
    doc: Dict[str, Any], viewer_id: Optional[str] = None
) -> TransferResponse:
    files = [
        TransferFileItem(
            id=f["id"],
            originalName=f["originalName"],
            extension=f.get("extension", ""),
            formatCategory=f.get("formatCategory", "FILE"),
            mimeType=f.get("mimeType", "application/octet-stream"),
            sizeBytes=f.get("sizeBytes", 0),
        )
        for f in doc.get("files", [])
    ]
    recipient_ids = doc.get("recipientIds") or []
    is_broadcast = doc.get("isBroadcast")
    if is_broadcast is None:
        is_broadcast = doc.get("recipientId") is None and len(recipient_ids) == 0
    seen_by = doc.get("seenBy") or []
    is_seen = bool(
        viewer_id and (viewer_id in seen_by or doc.get("senderId") == viewer_id)
    )

    return TransferResponse(
        id=str(doc["_id"]),
        organizationId=doc["organizationId"],
        title=doc["title"],
        message=doc.get("message", ""),
        senderId=doc["senderId"],
        senderName=doc["senderName"],
        senderRole=doc.get("senderRole", "Member"),
        recipientId=doc.get("recipientId"),
        recipientIds=recipient_ids,
        recipientName=doc.get("recipientName", "All Workspace Members"),
        recipientRole=doc.get("recipientRole"),
        isBroadcast=bool(is_broadcast),
        isSeen=is_seen,
        totalSizeBytes=doc.get("totalSizeBytes", sum(f.sizeBytes for f in files)),
        fileCount=len(files),
        files=files,
        createdAt=ensure_utc(doc["createdAt"]),
    )


def _user_can_access_transfer(doc: Dict[str, Any], current_user: Dict[str, Any]) -> bool:
    if doc.get("organizationId") != current_user["organizationId"]:
        return False
    if current_user.get("role") == "Owner":
        return True
    recipient_id = doc.get("recipientId")
    recipient_ids = doc.get("recipientIds") or []
    is_broadcast = doc.get("isBroadcast")
    if is_broadcast or (recipient_id is None and len(recipient_ids) == 0):
        return True
    uid = current_user["id"]
    return doc.get("senderId") == uid or recipient_id == uid or uid in recipient_ids


def _parse_recipient_ids(
    recipient_id: Optional[str], recipient_ids_raw: Optional[str]
) -> List[str]:
    collected: List[str] = []
    if recipient_ids_raw and recipient_ids_raw.strip():
        raw = recipient_ids_raw.strip()
        if raw.startswith("["):
            try:
                parsed = json.loads(raw)
                if isinstance(parsed, list):
                    collected.extend(str(item).strip() for item in parsed if str(item).strip())
            except json.JSONDecodeError:
                pass
        else:
            collected.extend(part.strip() for part in raw.split(",") if part.strip())

    if recipient_id and recipient_id.strip() and recipient_id.strip().upper() != "ALL":
        collected.append(recipient_id.strip())

    seen = set()
    unique: List[str] = []
    for item in collected:
        if item.upper() == "ALL":
            return []
        if item not in seen:
            seen.add(item)
            unique.append(item)
    return unique


@router.get("", response_model=List[TransferResponse])
async def list_transfers(
    scope: str = Query(default="all"),
    fmt: str = Query(default="ALL"),
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    org_id = current_user["organizationId"]
    uid = current_user["id"]
    is_owner = current_user.get("role") == "Owner"

    broadcast_match = [
        {"isBroadcast": True},
        {"recipientId": None, "recipientIds": {"$exists": False}},
    ]

    query: Dict[str, Any] = {"organizationId": org_id}
    if scope == "sent":
        query["senderId"] = uid
    elif scope == "received":
        query["$or"] = [*broadcast_match, {"recipientId": uid}, {"recipientIds": uid}]
        query["senderId"] = {"$ne": uid}
    elif not is_owner:
        query["$or"] = [
            *broadcast_match,
            {"senderId": uid},
            {"recipientId": uid},
            {"recipientIds": uid},
        ]

    if fmt and fmt.upper() != "ALL":
        query["files.formatCategory"] = fmt.upper()

    docs = (
        await db.file_transfers.find(query)
        .sort("createdAt", -1)
        .to_list(length=200)
    )
    return [_serialize_transfer(doc, uid) for doc in docs]


@router.get("/unread-count")
async def get_unread_transfer_count(
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    org_id = current_user["organizationId"]
    uid = current_user["id"]
    is_owner = current_user.get("role") == "Owner"
    broadcast_match = [
        {"isBroadcast": True},
        {"recipientId": None, "recipientIds": {"$exists": False}},
    ]
    query: Dict[str, Any] = {
        "organizationId": org_id,
        "senderId": {"$ne": uid},
        "seenBy": {"$ne": uid},
    }
    if not is_owner:
        query["$or"] = [*broadcast_match, {"recipientId": uid}, {"recipientIds": uid}]

    unseen_count = await db.file_transfers.count_documents(query)
    return {"unseenCount": unseen_count}


@router.post("/mark-all-seen")
async def mark_all_transfers_seen(
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    org_id = current_user["organizationId"]
    uid = current_user["id"]
    is_owner = current_user.get("role") == "Owner"
    broadcast_match = [
        {"isBroadcast": True},
        {"recipientId": None, "recipientIds": {"$exists": False}},
    ]
    query: Dict[str, Any] = {
        "organizationId": org_id,
        "senderId": {"$ne": uid},
    }
    if not is_owner:
        query["$or"] = [*broadcast_match, {"recipientId": uid}, {"recipientIds": uid}]

    await db.file_transfers.update_many(query, {"$addToSet": {"seenBy": uid}})
    return {"ok": True}


@router.post("/{transfer_id}/seen")
async def mark_transfer_seen(
    transfer_id: str,
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    oid = parse_object_id(transfer_id, label="transferId")
    doc = await db.file_transfers.find_one({"_id": oid})
    if not doc or not _user_can_access_transfer(doc, current_user):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="File transfer not found in your workspace",
        )
    await db.file_transfers.update_one(
        {"_id": oid},
        {"$addToSet": {"seenBy": current_user["id"]}},
    )
    return {"ok": True, "id": transfer_id}


@router.post("/upload", response_model=TransferResponse, status_code=status.HTTP_201_CREATED)
async def upload_transfer(
    files: List[UploadFile] = File(...),
    title: Optional[str] = Form(default=None),
    message: Optional[str] = Form(default=None),
    recipientId: Optional[str] = Form(default=None),
    recipientIds: Optional[str] = Form(default=None),
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    if not files:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please attach at least one file to transfer.",
        )

    org_id = current_user["organizationId"]
    requested_ids = _parse_recipient_ids(recipientId, recipientIds)
    target_recipient_id: Optional[str] = None
    target_recipient_ids: List[str] = []
    recipient_name = "All Workspace Members"
    recipient_role: Optional[str] = None
    is_broadcast = True

    if requested_ids:
        resolved_recipients: List[Dict[str, str]] = []
        for clean_id in requested_ids:
            parse_object_id(clean_id, label="recipientId")
            found = await get_org_member(db, org_id, clean_id)
            if not found:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="One or more selected recipients were not found in this workspace.",
                )
            recipient_doc, membership = found
            resolved_recipients.append(
                {
                    "id": str(recipient_doc["_id"]),
                    "name": recipient_doc["name"],
                    "role": membership.get("role", recipient_doc.get("role", "Member")),
                }
            )

        is_broadcast = False
        target_recipient_ids = [r["id"] for r in resolved_recipients]
        if len(resolved_recipients) == 1:
            target_recipient_id = resolved_recipients[0]["id"]
            recipient_name = resolved_recipients[0]["name"]
            recipient_role = resolved_recipients[0]["role"]
        else:
            target_recipient_id = None
            recipient_name = ", ".join(r["name"] for r in resolved_recipients)
            recipient_role = f"{len(resolved_recipients)} selected members"

    now = datetime.now(timezone.utc)
    transfer_object_id = ObjectId()
    bucket = get_gridfs_bucket(db)

    saved_files: List[Dict[str, Any]] = []
    uploaded_gridfs_ids: List[ObjectId] = []
    total_size = 0

    try:
        for upload in files:
            original_name = _sanitize_original_filename(upload.filename)
            ext = Path(original_name).suffix.lower()
            mime_type = _resolve_mime_type(original_name, upload.content_type)
            fmt_category = _resolve_format_category(ext, mime_type)

            file_id = uuid.uuid4().hex[:16]
            grid_in = bucket.open_upload_stream(
                original_name,
                metadata={
                    "organizationId": org_id,
                    "transferId": str(transfer_object_id),
                    "fileId": file_id,
                    "mimeType": mime_type,
                },
            )

            size_bytes = 0
            try:
                while True:
                    chunk = await upload.read(1024 * 1024)
                    if not chunk:
                        break
                    await grid_in.write(chunk)
                    size_bytes += len(chunk)
            finally:
                await grid_in.close()

            uploaded_gridfs_ids.append(grid_in._id)
            await upload.close()
            total_size += size_bytes
            saved_files.append(
                {
                    "id": file_id,
                    "originalName": original_name,
                    "extension": ext,
                    "formatCategory": fmt_category,
                    "mimeType": mime_type,
                    "sizeBytes": size_bytes,
                    "gridfsId": str(grid_in._id),
                }
            )
    except Exception:
        for gid in uploaded_gridfs_ids:
            try:
                await bucket.delete(gid)
            except Exception:
                pass
        raise

    clean_title = (title or "").strip()
    if not clean_title:
        clean_title = (
            saved_files[0]["originalName"]
            if len(saved_files) == 1
            else f"{len(saved_files)} Workspace Files"
        )

    transfer_doc = {
        "_id": transfer_object_id,
        "organizationId": org_id,
        "title": clean_title,
        "message": (message or "").strip(),
        "senderId": current_user["id"],
        "senderName": current_user["name"],
        "senderRole": current_user["role"],
        "recipientId": target_recipient_id,
        "recipientIds": target_recipient_ids,
        "recipientName": recipient_name,
        "recipientRole": recipient_role,
        "isBroadcast": is_broadcast,
        "seenBy": [current_user["id"]],
        "totalSizeBytes": total_size,
        "files": saved_files,
        "createdAt": now,
    }
    await db.file_transfers.insert_one(transfer_doc)

    await log_audit_event(
        db,
        organization_id=org_id,
        actor_name=current_user["name"],
        actor_role=current_user["role"],
        action="TRANSFER_CREATED",
        details=(
            f"Uploaded {len(saved_files)} file(s) '{clean_title}' "
            f"for {recipient_name}"
        ),
    )

    return _serialize_transfer(transfer_doc, current_user["id"])


@router.get("/{transfer_id}/files/{file_id}")
async def download_transfer_file(
    transfer_id: str,
    file_id: str,
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    oid = parse_object_id(transfer_id, label="transferId")
    doc = await db.file_transfers.find_one({"_id": oid})
    if not doc or not _user_can_access_transfer(doc, current_user):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="File transfer not found in your workspace",
        )

    file_meta = next((f for f in doc.get("files", []) if f.get("id") == file_id), None)
    if not file_meta:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Requested file not found in this transfer",
        )

    media_type = file_meta.get("mimeType") or "application/octet-stream"
    dl_headers = {
        "Content-Disposition": _content_disposition_attachment(
            file_meta["originalName"]
        ),
        "X-Content-Type-Options": "nosniff",
    }

    gridfs_id = file_meta.get("gridfsId")
    if gridfs_id and ObjectId.is_valid(gridfs_id):
        bucket = get_gridfs_bucket(db)
        try:
            grid_out = await bucket.open_download_stream(ObjectId(gridfs_id))
        except Exception:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Stored GridFS file could not be located",
            )

        await db.file_transfers.update_one(
            {"_id": oid},
            {"$addToSet": {"seenBy": current_user["id"]}},
        )

        async def stream_gridfs():
            while True:
                chunk = await grid_out.readchunk()
                if not chunk:
                    break
                yield chunk

        return StreamingResponse(
            stream_gridfs(),
            media_type=media_type,
            headers=dl_headers,
        )

    org_id = doc["organizationId"]
    disk_name = file_meta.get("diskName", "")
    disk_path = (UPLOAD_ROOT / org_id / transfer_id / disk_name).resolve()
    if not disk_name or not disk_path.is_relative_to(UPLOAD_ROOT.resolve()) or not disk_path.is_file():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Stored file binary could not be located on server",
        )

    await db.file_transfers.update_one(
        {"_id": oid},
        {"$addToSet": {"seenBy": current_user["id"]}},
    )

    return FileResponse(
        path=str(disk_path),
        media_type=media_type,
        headers=dl_headers,
    )


@router.get("/{transfer_id}/download-zip")
async def download_transfer_zip(
    transfer_id: str,
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    oid = parse_object_id(transfer_id, label="transferId")
    doc = await db.file_transfers.find_one({"_id": oid})
    if not doc or not _user_can_access_transfer(doc, current_user):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="File transfer not found in your workspace",
        )

    org_id = doc["organizationId"]
    bucket = get_gridfs_bucket(db)
    buf = io.BytesIO()
    seen_names: Dict[str, int] = {}

    with zipfile.ZipFile(buf, mode="w", compression=zipfile.ZIP_DEFLATED) as zf:
        for file_meta in doc.get("files", []):
            orig = file_meta["originalName"]
            if orig in seen_names:
                seen_names[orig] += 1
                stem = Path(orig).stem
                suffix = Path(orig).suffix
                arc_name = f"{stem} ({seen_names[orig]}){suffix}"
            else:
                seen_names[orig] = 0
                arc_name = orig

            gridfs_id = file_meta.get("gridfsId")
            if gridfs_id and ObjectId.is_valid(gridfs_id):
                try:
                    grid_out = await bucket.open_download_stream(ObjectId(gridfs_id))
                    data = await grid_out.read()
                    zf.writestr(arc_name, data)
                    continue
                except Exception:
                    continue

            disk_name = file_meta.get("diskName", "")
            disk_path = (UPLOAD_ROOT / org_id / transfer_id / disk_name).resolve()
            if disk_name and disk_path.is_relative_to(UPLOAD_ROOT.resolve()) and disk_path.is_file():
                zf.write(disk_path, arcname=arc_name)

    zip_title = re.sub(r"[^A-Za-z0-9._-]+", "-", doc.get("title", "transfer")).strip("-")
    zip_filename = f"{zip_title or 'paypulse-transfer'}.zip"

    await db.file_transfers.update_one(
        {"_id": oid},
        {"$addToSet": {"seenBy": current_user["id"]}},
    )

    return Response(
        content=buf.getvalue(),
        media_type="application/zip",
        headers={
            "Content-Disposition": _content_disposition_attachment(zip_filename),
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.delete("/{transfer_id}", status_code=status.HTTP_200_OK)
async def delete_transfer(
    transfer_id: str,
    current_user: Dict[str, Any] = Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_db),
):
    oid = parse_object_id(transfer_id, label="transferId")
    org_id = current_user["organizationId"]
    doc = await db.file_transfers.find_one({"_id": oid, "organizationId": org_id})
    if not doc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="File transfer not found in this workspace",
        )

    if current_user.get("role") != "Owner" and doc.get("senderId") != current_user["id"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the sender or Workspace Owner can delete this transfer.",
        )

    await db.file_transfers.delete_one({"_id": oid, "organizationId": org_id})
    bucket = get_gridfs_bucket(db)
    for file_meta in doc.get("files", []):
        gid = file_meta.get("gridfsId")
        if gid and ObjectId.is_valid(gid):
            try:
                await bucket.delete(ObjectId(gid))
            except Exception:
                pass
    storage_dir = (UPLOAD_ROOT / org_id / transfer_id).resolve()
    if storage_dir.is_relative_to(UPLOAD_ROOT.resolve()):
        shutil.rmtree(storage_dir, ignore_errors=True)

    await log_audit_event(
        db,
        organization_id=org_id,
        actor_name=current_user["name"],
        actor_role=current_user["role"],
        action="TRANSFER_DELETED",
        details=f"Deleted transfer '{doc.get('title', transfer_id)}' ({len(doc.get('files', []))} files)",
    )
    return {"message": "Transfer deleted", "id": transfer_id}
