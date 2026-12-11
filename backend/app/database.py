import asyncio
import json
import logging
import re
import sqlite3
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Tuple
from urllib.parse import quote, urlparse

import aiosqlite
import asyncpg
import httpx

from app.config import get_settings

logger = logging.getLogger("paypulse.database")

_HEX24_RE = re.compile(r"^[0-9a-fA-F]{24}$")
_UUID_RE = re.compile(
    r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"
)
_DATETIME_KEYS = {
    "createdAt",
    "updatedAt",
    "acceptedAt",
    "paidAt",
    "timestamp",
    "lastUsedAt",
    "expiresAt",
    "revokedAt",
}

ENTITY_TABLES = (
    "users",
    "organizations",
    "memberships",
    "tasks",
    "invoices",
    "payment_orders",
    "audit_logs",
    "vault_notes",
    "invites",
    "custom_roles",
    "smtp_configs",
    "direct_messages",
    "api_keys",
    "file_transfers",
)


class DocId(str):
    """Lightweight string ID drop-in compatible with 24-char hex IDs and UUIDs."""

    def __new__(cls, value: Optional[Any] = None) -> "DocId":
        if value is None:
            return super().__new__(cls, uuid.uuid4().hex[:24])
        if isinstance(value, DocId):
            return value
        return super().__new__(cls, str(value))

    @staticmethod
    def is_valid(value: Any) -> bool:
        if not isinstance(value, str):
            return False
        return bool(_HEX24_RE.fullmatch(value) or _UUID_RE.fullmatch(value))


# Compatibility alias so existing routers work without pymongo/bson
ObjectId = DocId


class DuplicateRecordError(Exception):
    """Raised when a unique database constraint is violated."""


class InsertOneResult:
    def __init__(self, inserted_id: DocId) -> None:
        self.inserted_id = inserted_id


class UpdateResult:
    def __init__(self, matched_count: int = 0, modified_count: int = 0) -> None:
        self.matched_count = matched_count
        self.modified_count = modified_count


class DeleteResult:
    def __init__(self, deleted_count: int = 0) -> None:
        self.deleted_count = deleted_count


def _parse_iso_datetime(value: str) -> Optional[datetime]:
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except ValueError:
        return None


def _to_json_safe(value: Any) -> Any:
    if isinstance(value, datetime):
        dt = value if value.tzinfo else value.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc).isoformat()
    if isinstance(value, DocId):
        return str(value)
    if isinstance(value, dict):
        return {str(k): _to_json_safe(v) for k, v in value.items() if k != "_id"}
    if isinstance(value, list):
        return [_to_json_safe(v) for v in value]
    return value


def _restore_datetimes(value: Any) -> Any:
    if isinstance(value, dict):
        out: Dict[str, Any] = {}
        for k, v in value.items():
            if k in _DATETIME_KEYS and isinstance(v, str):
                parsed = _parse_iso_datetime(v)
                out[k] = parsed if parsed is not None else v
            else:
                out[k] = _restore_datetimes(v)
        return out
    if isinstance(value, list):
        return [_restore_datetimes(item) for item in value]
    return value


def _hydrate_doc(doc_id: str, raw_data: Any) -> Dict[str, Any]:
    if isinstance(raw_data, str):
        parsed = json.loads(raw_data)
    elif isinstance(raw_data, dict):
        parsed = dict(raw_data)
    else:
        parsed = {}
    hydrated = _restore_datetimes(parsed)
    hydrated["_id"] = DocId(doc_id)
    return hydrated


_MISSING = object()


def _get_nested(doc: Dict[str, Any], dotted_key: str) -> Any:
    if dotted_key == "_id":
        return str(doc.get("_id", ""))
    parts = dotted_key.split(".")
    cur: Any = doc
    for part in parts:
        if isinstance(cur, dict) and part in cur:
            cur = cur[part]
        else:
            return _MISSING
    return cur


def _normalize_cmp(value: Any) -> Any:
    if isinstance(value, DocId):
        return str(value)
    return value


def _match_condition(doc: Dict[str, Any], key: str, expected: Any) -> bool:
    actual = _get_nested(doc, key)
    if isinstance(expected, dict) and any(k.startswith("$") for k in expected.keys()):
        for op, op_val in expected.items():
            if op == "$exists":
                exists = actual is not _MISSING
                if bool(op_val) != exists:
                    return False
            elif op == "$ne":
                target = _normalize_cmp(op_val)
                if actual is not _MISSING:
                    if isinstance(actual, list):
                        if target in actual:
                            return False
                    elif _normalize_cmp(actual) == target:
                        return False
            elif op == "$in":
                candidates = [_normalize_cmp(v) for v in (op_val or [])]
                if actual is _MISSING:
                    return False
                if isinstance(actual, list):
                    if not any(_normalize_cmp(item) in candidates for item in actual):
                        return False
                elif _normalize_cmp(actual) not in candidates:
                    return False
            elif op == "$nin":
                candidates = [_normalize_cmp(v) for v in (op_val or [])]
                if actual is not _MISSING:
                    if isinstance(actual, list):
                        if any(_normalize_cmp(item) in candidates for item in actual):
                            return False
                    elif _normalize_cmp(actual) in candidates:
                        return False
            elif op in {"$lt", "$lte", "$gt", "$gte"}:
                if actual is _MISSING or actual is None:
                    return False
                try:
                    if op == "$lt" and not (actual < op_val):
                        return False
                    if op == "$lte" and not (actual <= op_val):
                        return False
                    if op == "$gt" and not (actual > op_val):
                        return False
                    if op == "$gte" and not (actual >= op_val):
                        return False
                except TypeError:
                    return False
            elif op == "$regex":
                if actual is _MISSING or not isinstance(actual, str):
                    return False
                flags = 0
                options = expected.get("$options", "")
                if "i" in options:
                    flags |= re.IGNORECASE
                if not re.search(op_val, actual, flags):
                    return False
            elif op == "$options":
                continue
        return True

    target = _normalize_cmp(expected)
    if target is None:
        return actual is _MISSING or actual is None
    if actual is _MISSING:
        return False
    if isinstance(actual, list) and not isinstance(target, list):
        return target in [_normalize_cmp(item) for item in actual]
    return _normalize_cmp(actual) == target


def _matches_filter(doc: Dict[str, Any], filter_dict: Optional[Dict[str, Any]]) -> bool:
    if not filter_dict:
        return True
    for key, val in filter_dict.items():
        if key == "$or":
            if not any(_matches_filter(doc, branch) for branch in (val or [])):
                return False
        elif key == "$and":
            if not all(_matches_filter(doc, branch) for branch in (val or [])):
                return False
        else:
            if not _match_condition(doc, key, val):
                return False
    return True


def _apply_update(doc: Dict[str, Any], update_dict: Dict[str, Any]) -> Tuple[Dict[str, Any], bool]:
    updated = dict(doc)
    changed = False

    if "$set" in update_dict:
        for k, v in update_dict["$set"].items():
            clean_val = _restore_datetimes(v) if isinstance(v, dict) else v
            if k in _DATETIME_KEYS and isinstance(v, str):
                parsed = _parse_iso_datetime(v)
                clean_val = parsed if parsed is not None else v
            if updated.get(k, _MISSING) != clean_val:
                updated[k] = clean_val
                changed = True

    if "$unset" in update_dict:
        for k in update_dict["$unset"].keys():
            if k in updated:
                del updated[k]
                changed = True

    if "$inc" in update_dict:
        for k, delta in update_dict["$inc"].items():
            cur = updated.get(k, 0) or 0
            updated[k] = cur + delta
            changed = True

    if "$addToSet" in update_dict:
        for k, item in update_dict["$addToSet"].items():
            existing = list(updated.get(k) or [])
            if item not in existing:
                existing.append(item)
                updated[k] = existing
                changed = True

    return updated, changed


def _sort_key(doc: Dict[str, Any], field: str) -> Tuple[int, Any]:
    val = _get_nested(doc, field)
    if val is _MISSING or val is None:
        return (0, "")
    if isinstance(val, datetime):
        return (1, ensure_utc_ts(val))
    if isinstance(val, (int, float)):
        return (1, val)
    return (1, str(val))


def ensure_utc_ts(dt: datetime) -> float:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.timestamp()


def _extract_pg_pushdown(filter_dict: Optional[Dict[str, Any]]) -> Tuple[str, List[Any]]:
    if not filter_dict:
        return "TRUE", []
    clauses: List[str] = []
    params: List[Any] = []

    def add_param(val: Any) -> str:
        params.append(val)
        return f"${len(params)}"

    if "_id" in filter_dict and isinstance(filter_dict["_id"], (str, DocId)):
        clauses.append(f"id = {add_param(str(filter_dict['_id']))}")
    if "organizationId" in filter_dict and isinstance(filter_dict["organizationId"], str):
        clauses.append(f"organization_id = {add_param(filter_dict['organizationId'])}")
    if "email" in filter_dict and isinstance(filter_dict["email"], str):
        clauses.append(f"data->>'email' = {add_param(filter_dict['email'])}")
    if "token" in filter_dict and isinstance(filter_dict["token"], str):
        clauses.append(f"data->>'token' = {add_param(filter_dict['token'])}")

    return (" AND ".join(clauses) if clauses else "TRUE"), params


def _extract_sqlite_pushdown(filter_dict: Optional[Dict[str, Any]]) -> Tuple[str, List[Any]]:
    if not filter_dict:
        return "1=1", []
    clauses: List[str] = []
    params: List[Any] = []

    if "_id" in filter_dict and isinstance(filter_dict["_id"], (str, DocId)):
        clauses.append("id = ?")
        params.append(str(filter_dict["_id"]))
    if "organizationId" in filter_dict and isinstance(filter_dict["organizationId"], str):
        clauses.append("organization_id = ?")
        params.append(filter_dict["organizationId"])

    return (" AND ".join(clauses) if clauses else "1=1"), params


class AsyncCursor:
    """Async cursor compatible with .sort(...).limit(...).to_list(length=...)."""

    def __init__(self, collection: "EntityCollection", filter_dict: Optional[Dict[str, Any]]) -> None:
        self._collection = collection
        self._filter = filter_dict or {}
        self._sorts: List[Tuple[str, int]] = []
        self._limit: Optional[int] = None

    def sort(self, key_or_list: Any, direction: Optional[int] = None) -> "AsyncCursor":
        if isinstance(key_or_list, list):
            for field, dir_val in key_or_list:
                self._sorts.append((field, int(dir_val)))
        elif isinstance(key_or_list, str):
            self._sorts.append((key_or_list, int(direction if direction is not None else 1)))
        return self

    def limit(self, count: int) -> "AsyncCursor":
        self._limit = count
        return self

    async def to_list(self, length: Optional[int] = None) -> List[Dict[str, Any]]:
        docs = await self._collection._fetch_matching(self._filter)
        for field, direction in reversed(self._sorts):
            docs.sort(key=lambda d: _sort_key(d, field), reverse=(direction < 0))
        cap = self._limit if self._limit is not None else length
        if cap is not None and cap >= 0:
            docs = docs[:cap]
        return docs


class EntityCollection:
    """Collection abstraction backed by a real PostgreSQL table (or local SQLite fallback)."""

    def __init__(self, db: "Database", table_name: str) -> None:
        self._db = db
        self.table = table_name

    async def _fetch_matching(self, filter_dict: Optional[Dict[str, Any]]) -> List[Dict[str, Any]]:
        if self._db.backend == "postgres":
            where_sql, params = _extract_pg_pushdown(filter_dict)
            sql = f"SELECT id, data FROM {self.table} WHERE {where_sql}"
            async with self._db.pool.acquire() as conn:
                rows = await conn.fetch(sql, *params)
            docs = [_hydrate_doc(r["id"], r["data"]) for r in rows]
        else:
            where_sql, params = _extract_sqlite_pushdown(filter_dict)
            sql = f"SELECT id, data FROM {self.table} WHERE {where_sql}"
            async with self._db.sqlite_conn.execute(sql, params) as cur:
                rows = await cur.fetchall()
            docs = [_hydrate_doc(r[0], r[1]) for r in rows]

        return [d for d in docs if _matches_filter(d, filter_dict)]

    def find(self, filter_dict: Optional[Dict[str, Any]] = None) -> AsyncCursor:
        return AsyncCursor(self, filter_dict)

    async def find_one(self, filter_dict: Optional[Dict[str, Any]] = None) -> Optional[Dict[str, Any]]:
        docs = await self._fetch_matching(filter_dict)
        return docs[0] if docs else None

    async def count_documents(self, filter_dict: Optional[Dict[str, Any]] = None) -> int:
        docs = await self._fetch_matching(filter_dict)
        return len(docs)

    async def insert_one(self, document: Dict[str, Any]) -> InsertOneResult:
        raw_id = document.get("_id")
        doc_id = DocId(raw_id) if raw_id is not None else DocId()
        org_id = document.get("organizationId")
        payload_json = json.dumps(_to_json_safe(document))
        created_at = document.get("createdAt") or document.get("timestamp") or datetime.now(timezone.utc)
        if isinstance(created_at, str):
            created_at = _parse_iso_datetime(created_at) or datetime.now(timezone.utc)

        if self._db.backend == "postgres":
            try:
                async with self._db.pool.acquire() as conn:
                    await conn.execute(
                        f"""
                        INSERT INTO {self.table} (id, organization_id, data, created_at, updated_at)
                        VALUES ($1, $2, $3::jsonb, $4, NOW())
                        """,
                        str(doc_id),
                        org_id,
                        payload_json,
                        created_at,
                    )
            except asyncpg.UniqueViolationError as exc:
                raise DuplicateRecordError(str(exc)) from exc
        else:
            async with self._db.sqlite_lock:
                try:
                    await self._db.sqlite_conn.execute(
                        f"""
                        INSERT INTO {self.table} (id, organization_id, data, created_at, updated_at)
                        VALUES (?, ?, ?, ?, ?)
                        """,
                        (
                            str(doc_id),
                            org_id,
                            payload_json,
                            created_at.isoformat(),
                            datetime.now(timezone.utc).isoformat(),
                        ),
                    )
                    await self._db.sqlite_conn.commit()
                except sqlite3.IntegrityError as exc:
                    raise DuplicateRecordError(str(exc)) from exc

        return InsertOneResult(doc_id)

    async def update_one(
        self, filter_dict: Dict[str, Any], update_dict: Dict[str, Any]
    ) -> UpdateResult:
        return await self._update_internal(filter_dict, update_dict, multi=False)

    async def update_many(
        self, filter_dict: Dict[str, Any], update_dict: Dict[str, Any]
    ) -> UpdateResult:
        return await self._update_internal(filter_dict, update_dict, multi=True)

    async def _update_internal(
        self,
        filter_dict: Dict[str, Any],
        update_dict: Dict[str, Any],
        multi: bool,
    ) -> UpdateResult:
        matched = 0
        modified = 0

        if self._db.backend == "postgres":
            where_sql, params = _extract_pg_pushdown(filter_dict)
            async with self._db.pool.acquire() as conn:
                async with conn.transaction():
                    rows = await conn.fetch(
                        f"SELECT id, data FROM {self.table} WHERE {where_sql} FOR UPDATE",
                        *params,
                    )
                    for row in rows:
                        doc = _hydrate_doc(row["id"], row["data"])
                        if not _matches_filter(doc, filter_dict):
                            continue
                        matched += 1
                        new_doc, changed = _apply_update(doc, update_dict)
                        if changed:
                            payload_json = json.dumps(_to_json_safe(new_doc))
                            try:
                                await conn.execute(
                                    f"""
                                    UPDATE {self.table}
                                    SET organization_id = $2, data = $3::jsonb, updated_at = NOW()
                                    WHERE id = $1
                                    """,
                                    str(doc["_id"]),
                                    new_doc.get("organizationId"),
                                    payload_json,
                                )
                            except asyncpg.UniqueViolationError as exc:
                                raise DuplicateRecordError(str(exc)) from exc
                            modified += 1
                        if not multi:
                            break
        else:
            where_sql, params = _extract_sqlite_pushdown(filter_dict)
            async with self._db.sqlite_lock:
                async with self._db.sqlite_conn.execute(
                    f"SELECT id, data FROM {self.table} WHERE {where_sql}",
                    params,
                ) as cur:
                    rows = await cur.fetchall()
                for row in rows:
                    doc = _hydrate_doc(row[0], row[1])
                    if not _matches_filter(doc, filter_dict):
                        continue
                    matched += 1
                    new_doc, changed = _apply_update(doc, update_dict)
                    if changed:
                        payload_json = json.dumps(_to_json_safe(new_doc))
                        try:
                            await self._db.sqlite_conn.execute(
                                f"""
                                UPDATE {self.table}
                                SET organization_id = ?, data = ?, updated_at = ?
                                WHERE id = ?
                                """,
                                (
                                    new_doc.get("organizationId"),
                                    payload_json,
                                    datetime.now(timezone.utc).isoformat(),
                                    str(doc["_id"]),
                                ),
                            )
                        except sqlite3.IntegrityError as exc:
                            raise DuplicateRecordError(str(exc)) from exc
                        modified += 1
                    if not multi:
                        break
                await self._db.sqlite_conn.commit()

        return UpdateResult(matched_count=matched, modified_count=modified)

    async def delete_one(self, filter_dict: Dict[str, Any]) -> DeleteResult:
        return await self._delete_internal(filter_dict, multi=False)

    async def delete_many(self, filter_dict: Dict[str, Any]) -> DeleteResult:
        return await self._delete_internal(filter_dict, multi=True)

    async def _delete_internal(self, filter_dict: Dict[str, Any], multi: bool) -> DeleteResult:
        docs = await self._fetch_matching(filter_dict)
        if not docs:
            return DeleteResult(deleted_count=0)
        ids = [str(d["_id"]) for d in (docs if multi else docs[:1])]

        if self._db.backend == "postgres":
            async with self._db.pool.acquire() as conn:
                await conn.execute(
                    f"DELETE FROM {self.table} WHERE id = ANY($1::text[])",
                    ids,
                )
        else:
            placeholders = ",".join("?" for _ in ids)
            async with self._db.sqlite_lock:
                await self._db.sqlite_conn.execute(
                    f"DELETE FROM {self.table} WHERE id IN ({placeholders})",
                    ids,
                )
                await self._db.sqlite_conn.commit()

        return DeleteResult(deleted_count=len(ids))


class _AsyncBytesDownloadStream:
    def __init__(self, data: bytes, chunk_size: int = 1024 * 1024) -> None:
        self._data = data
        self._offset = 0
        self._chunk_size = chunk_size

    async def read(self) -> bytes:
        if self._offset >= len(self._data):
            return b""
        remaining = self._data[self._offset :]
        self._offset = len(self._data)
        return remaining

    async def readchunk(self) -> bytes:
        if self._offset >= len(self._data):
            return b""
        end = min(self._offset + self._chunk_size, len(self._data))
        chunk = self._data[self._offset : end]
        self._offset = end
        return chunk


class _AsyncUploadStream:
    def __init__(
        self,
        bucket: "SupabaseFileBucket",
        filename: str,
        metadata: Optional[Dict[str, Any]] = None,
    ) -> None:
        self._bucket = bucket
        self._filename = filename
        self._metadata = metadata or {}
        self._buffer = bytearray()
        self._id = DocId()
        self._closed = False

    async def write(self, chunk: bytes) -> None:
        self._buffer.extend(chunk)

    async def close(self) -> None:
        if self._closed:
            return
        self._closed = True
        await self._bucket._save_bytes(
            file_id=self._id,
            filename=self._filename,
            raw_bytes=bytes(self._buffer),
            metadata=self._metadata,
        )


class SupabaseFileBucket:
    """File storage bucket supporting Supabase Storage REST API and PostgreSQL BYTEA."""

    def __init__(self, db: "Database") -> None:
        self._db = db

    def open_upload_stream(
        self,
        filename: str,
        metadata: Optional[Dict[str, Any]] = None,
    ) -> _AsyncUploadStream:
        return _AsyncUploadStream(self, filename, metadata)

    async def upload_from_stream(
        self,
        filename: str,
        source: Any,
        metadata: Optional[Dict[str, Any]] = None,
    ) -> DocId:
        if isinstance(source, (bytes, bytearray)):
            raw_bytes = bytes(source)
        elif hasattr(source, "read"):
            maybe = source.read()
            if asyncio.iscoroutine(maybe):
                raw_bytes = await maybe
            else:
                raw_bytes = maybe
        else:
            raw_bytes = bytes(source)

        file_id = DocId()
        await self._save_bytes(
            file_id=file_id,
            filename=filename,
            raw_bytes=raw_bytes,
            metadata=metadata or {},
        )
        return file_id

    async def _ensure_supabase_bucket(self, client: httpx.AsyncClient, headers: Dict[str, str], bucket: str) -> None:
        settings = get_settings()
        base = settings.SUPABASE_URL.rstrip("/")
        resp = await client.get(f"{base}/storage/v1/bucket/{quote(bucket, safe='')}", headers=headers)
        if resp.status_code == 200:
            return
        await client.post(
            f"{base}/storage/v1/bucket",
            headers={**headers, "Content-Type": "application/json"},
            json={"id": bucket, "name": bucket, "public": False},
        )

    async def _save_bytes(
        self,
        file_id: DocId,
        filename: str,
        raw_bytes: bytes,
        metadata: Dict[str, Any],
    ) -> None:
        settings = get_settings()
        org_id = str(metadata.get("organizationId") or "shared")
        transfer_id = str(metadata.get("transferId") or "")
        mime_type = str(metadata.get("mimeType") or "application/octet-stream")
        safe_name = re.sub(r"[^A-Za-z0-9._-]+", "_", filename) or "file.bin"

        storage_backend = "postgres" if self._db.backend == "postgres" else "sqlite"
        storage_path: Optional[str] = None
        db_blob: Optional[bytes] = raw_bytes

        if settings.has_supabase_storage:
            bucket = settings.SUPABASE_STORAGE_BUCKET.strip() or "transfers"
            object_path = f"{org_id}/{file_id}_{safe_name}"
            base = settings.SUPABASE_URL.rstrip("/")
            headers = {
                "Authorization": f"Bearer {settings.SUPABASE_SERVICE_ROLE_KEY}",
                "apikey": settings.SUPABASE_SERVICE_ROLE_KEY,
            }
            async with httpx.AsyncClient(timeout=30.0) as client:
                up_resp = await client.post(
                    f"{base}/storage/v1/object/{quote(bucket, safe='')}/{object_path}",
                    headers={
                        **headers,
                        "Content-Type": mime_type,
                        "x-upsert": "true",
                    },
                    content=raw_bytes,
                )
                if up_resp.status_code in {400, 404} and "bucket" in up_resp.text.lower():
                    await self._ensure_supabase_bucket(client, headers, bucket)
                    up_resp = await client.post(
                        f"{base}/storage/v1/object/{quote(bucket, safe='')}/{object_path}",
                        headers={
                            **headers,
                            "Content-Type": mime_type,
                            "x-upsert": "true",
                        },
                        content=raw_bytes,
                    )
                if up_resp.status_code in {200, 201}:
                    storage_backend = "supabase_storage"
                    storage_path = object_path
                    db_blob = None
                else:
                    logger.warning(
                        "Supabase Storage upload returned %s (%s); storing binary in PostgreSQL transfer_files.",
                        up_resp.status_code,
                        up_resp.text[:200],
                    )

        if self._db.backend == "postgres":
            async with self._db.pool.acquire() as conn:
                await conn.execute(
                    """
                    INSERT INTO transfer_files
                        (id, transfer_id, organization_id, filename, content_type, size_bytes, storage_backend, storage_path, data)
                    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
                    """,
                    str(file_id),
                    transfer_id,
                    org_id,
                    filename,
                    mime_type,
                    len(raw_bytes),
                    storage_backend,
                    storage_path,
                    db_blob,
                )
        else:
            async with self._db.sqlite_lock:
                await self._db.sqlite_conn.execute(
                    """
                    INSERT INTO transfer_files
                        (id, transfer_id, organization_id, filename, content_type, size_bytes, storage_backend, storage_path, data, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        str(file_id),
                        transfer_id,
                        org_id,
                        filename,
                        mime_type,
                        len(raw_bytes),
                        storage_backend,
                        storage_path,
                        db_blob,
                        datetime.now(timezone.utc).isoformat(),
                    ),
                )
                await self._db.sqlite_conn.commit()

    async def open_download_stream(self, file_id: Any) -> _AsyncBytesDownloadStream:
        fid = str(file_id)
        if self._db.backend == "postgres":
            async with self._db.pool.acquire() as conn:
                row = await conn.fetchrow(
                    "SELECT storage_backend, storage_path, data FROM transfer_files WHERE id = $1",
                    fid,
                )
        else:
            async with self._db.sqlite_conn.execute(
                "SELECT storage_backend, storage_path, data FROM transfer_files WHERE id = ?",
                (fid,),
            ) as cur:
                row = await cur.fetchone()

        if not row:
            raise FileNotFoundError(f"Stored file {fid} not found")

        storage_backend = row[0]
        storage_path = row[1]
        raw_data = row[2]

        if storage_backend == "supabase_storage" and storage_path:
            settings = get_settings()
            bucket = settings.SUPABASE_STORAGE_BUCKET.strip() or "transfers"
            base = settings.SUPABASE_URL.rstrip("/")
            headers = {
                "Authorization": f"Bearer {settings.SUPABASE_SERVICE_ROLE_KEY}",
                "apikey": settings.SUPABASE_SERVICE_ROLE_KEY,
            }
            async with httpx.AsyncClient(timeout=30.0) as client:
                resp = await client.get(
                    f"{base}/storage/v1/object/{quote(bucket, safe='')}/{storage_path}",
                    headers=headers,
                )
            if resp.status_code != 200:
                raise FileNotFoundError(
                    f"Supabase Storage download failed ({resp.status_code})"
                )
            return _AsyncBytesDownloadStream(resp.content)

        if raw_data is None:
            raise FileNotFoundError(f"Binary payload missing for file {fid}")
        return _AsyncBytesDownloadStream(bytes(raw_data))

    async def delete(self, file_id: Any) -> None:
        fid = str(file_id)
        if self._db.backend == "postgres":
            async with self._db.pool.acquire() as conn:
                row = await conn.fetchrow(
                    "SELECT storage_backend, storage_path FROM transfer_files WHERE id = $1",
                    fid,
                )
                await conn.execute("DELETE FROM transfer_files WHERE id = $1", fid)
        else:
            async with self._db.sqlite_conn.execute(
                "SELECT storage_backend, storage_path FROM transfer_files WHERE id = ?",
                (fid,),
            ) as cur:
                row = await cur.fetchone()
            async with self._db.sqlite_lock:
                await self._db.sqlite_conn.execute(
                    "DELETE FROM transfer_files WHERE id = ?",
                    (fid,),
                )
                await self._db.sqlite_conn.commit()

        if row and row[0] == "supabase_storage" and row[1]:
            settings = get_settings()
            if settings.has_supabase_storage:
                bucket = settings.SUPABASE_STORAGE_BUCKET.strip() or "transfers"
                base = settings.SUPABASE_URL.rstrip("/")
                headers = {
                    "Authorization": f"Bearer {settings.SUPABASE_SERVICE_ROLE_KEY}",
                    "apikey": settings.SUPABASE_SERVICE_ROLE_KEY,
                }
                async with httpx.AsyncClient(timeout=15.0) as client:
                    await client.delete(
                        f"{base}/storage/v1/object/{quote(bucket, safe='')}/{row[1]}",
                        headers=headers,
                    )


class Database:
    """Async PostgreSQL (Supabase) database handle with local SQLite fallback."""

    def __init__(self) -> None:
        self.backend: str = "sqlite"
        self.pool: Optional[asyncpg.Pool] = None
        self.sqlite_conn: Optional[aiosqlite.Connection] = None
        self.sqlite_lock = asyncio.Lock()
        self._collections: Dict[str, EntityCollection] = {
            name: EntityCollection(self, name) for name in ENTITY_TABLES
        }

    def __getattr__(self, name: str) -> EntityCollection:
        if name in self._collections:
            return self._collections[name]
        raise AttributeError(f"Unknown database table: {name}")

    def __getitem__(self, name: str) -> EntityCollection:
        if name in self._collections:
            return self._collections[name]
        raise KeyError(f"Unknown database table: {name}")

    async def connect(self) -> None:
        settings = get_settings()
        db_url = settings.normalized_database_url
        if settings.is_postgres:
            parsed = urlparse(db_url)
            host = (parsed.hostname or "").lower()
            is_local_pg = host in {"localhost", "127.0.0.1", "::1"}
            ssl_mode = None if (is_local_pg or "sslmode=disable" in db_url.lower()) else "require"
            self.pool = await asyncpg.create_pool(
                dsn=db_url,
                min_size=1,
                max_size=10,
                statement_cache_size=0,
                timeout=15.0,
                ssl=ssl_mode,
            )
            self.backend = "postgres"
            logger.info("Connected to PostgreSQL (Supabase/Cloud) database pool")
        else:
            db_path = Path(settings.LOCAL_SQLITE_PATH)
            if not db_path.is_absolute():
                db_path = Path(__file__).resolve().parents[1] / db_path
            self.sqlite_conn = await aiosqlite.connect(str(db_path))
            await self.sqlite_conn.execute("PRAGMA journal_mode=WAL;")
            self.backend = "sqlite"
            logger.warning(
                "DATABASE_URL is not configured; using local SQLite fallback at %s",
                db_path,
            )

    async def ping(self) -> Tuple[str, str]:
        if self.backend == "postgres" and self.pool is not None:
            async with self.pool.acquire() as conn:
                await conn.fetchval("SELECT 1")
                await conn.fetchval("SELECT COUNT(*) FROM transfer_files")
            settings = get_settings()
            storage_mode = (
                "supabase-storage" if settings.has_supabase_storage else "supabase-postgres"
            )
            return "supabase-postgres", storage_mode
        if self.sqlite_conn is not None:
            async with self.sqlite_lock:
                async with self.sqlite_conn.execute("SELECT 1") as cur:
                    await cur.fetchone()
                async with self.sqlite_conn.execute("SELECT COUNT(*) FROM transfer_files") as cur:
                    await cur.fetchone()
            return "sqlite-local", "sqlite-blob"
        raise RuntimeError("Database is not initialized")


_db_instance: Optional[Database] = None
_connect_lock = asyncio.Lock()


async def get_database() -> Database:
    global _db_instance
    if _db_instance is not None:
        return _db_instance
    async with _connect_lock:
        if _db_instance is None:
            instance = Database()
            await instance.connect()
            _db_instance = instance
    return _db_instance


async def get_db() -> Database:
    return await get_database()


def get_gridfs_bucket(db: Optional[Database] = None) -> SupabaseFileBucket:
    """Return the workspace file storage bucket (Supabase Storage or PostgreSQL BYTEA)."""
    target_db = db if db is not None else _db_instance
    if target_db is None:
        raise RuntimeError("Database must be initialized before accessing file storage")
    return SupabaseFileBucket(target_db)


async def ensure_indexes() -> None:
    """Create PostgreSQL (Supabase) or SQLite tables, indexes, and baseline plan quotas."""
    db = await get_database()

    if db.backend == "postgres":
        async with db.pool.acquire() as conn:
            for table in ENTITY_TABLES:
                await conn.execute(
                    f"""
                    CREATE TABLE IF NOT EXISTS {table} (
                        id TEXT PRIMARY KEY,
                        organization_id TEXT,
                        data JSONB NOT NULL,
                        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                    )
                    """
                )
                await conn.execute(
                    f"CREATE INDEX IF NOT EXISTS idx_{table}_org ON {table} (organization_id)"
                )
            await conn.execute(
                """
                CREATE TABLE IF NOT EXISTS transfer_files (
                    id TEXT PRIMARY KEY,
                    transfer_id TEXT,
                    organization_id TEXT,
                    filename TEXT NOT NULL,
                    content_type TEXT NOT NULL DEFAULT 'application/octet-stream',
                    size_bytes BIGINT NOT NULL DEFAULT 0,
                    storage_backend TEXT NOT NULL DEFAULT 'postgres',
                    storage_path TEXT,
                    data BYTEA,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                )
                """
            )
            await conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_transfer_files_org ON transfer_files (organization_id)"
            )
            await conn.execute(
                "CREATE UNIQUE INDEX IF NOT EXISTS uq_users_email ON users ((data->>'email'))"
            )
            await conn.execute(
                "CREATE UNIQUE INDEX IF NOT EXISTS uq_memberships_user_org ON memberships ((data->>'userId'), organization_id)"
            )
            await conn.execute(
                "CREATE UNIQUE INDEX IF NOT EXISTS uq_invoices_number ON invoices ((data->>'invoiceNumber'))"
            )
            await conn.execute(
                "CREATE UNIQUE INDEX IF NOT EXISTS uq_invoices_utr ON invoices ((data->>'utrNumber')) WHERE (data->>'utrNumber') IS NOT NULL"
            )
            await conn.execute(
                "CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_orders_org_order ON payment_orders (organization_id, (data->>'orderId'))"
            )
            await conn.execute(
                "CREATE UNIQUE INDEX IF NOT EXISTS uq_invites_token ON invites ((data->>'token'))"
            )
            await conn.execute(
                "CREATE UNIQUE INDEX IF NOT EXISTS uq_custom_roles_org_name ON custom_roles (organization_id, (data->>'name'))"
            )
    else:
        async with db.sqlite_lock:
            for table in ENTITY_TABLES:
                await db.sqlite_conn.execute(
                    f"""
                    CREATE TABLE IF NOT EXISTS {table} (
                        id TEXT PRIMARY KEY,
                        organization_id TEXT,
                        data TEXT NOT NULL,
                        created_at TEXT NOT NULL,
                        updated_at TEXT NOT NULL
                    )
                    """
                )
                await db.sqlite_conn.execute(
                    f"CREATE INDEX IF NOT EXISTS idx_{table}_org ON {table} (organization_id)"
                )
            await db.sqlite_conn.execute(
                """
                CREATE TABLE IF NOT EXISTS transfer_files (
                    id TEXT PRIMARY KEY,
                    transfer_id TEXT,
                    organization_id TEXT,
                    filename TEXT NOT NULL,
                    content_type TEXT NOT NULL DEFAULT 'application/octet-stream',
                    size_bytes INTEGER NOT NULL DEFAULT 0,
                    storage_backend TEXT NOT NULL DEFAULT 'sqlite',
                    storage_path TEXT,
                    data BLOB,
                    created_at TEXT NOT NULL
                )
                """
            )
            await db.sqlite_conn.execute(
                "CREATE UNIQUE INDEX IF NOT EXISTS uq_users_email ON users (json_extract(data, '$.email'))"
            )
            await db.sqlite_conn.execute(
                "CREATE UNIQUE INDEX IF NOT EXISTS uq_memberships_user_org ON memberships (json_extract(data, '$.userId'), organization_id)"
            )
            await db.sqlite_conn.execute(
                "CREATE UNIQUE INDEX IF NOT EXISTS uq_invoices_number ON invoices (json_extract(data, '$.invoiceNumber'))"
            )
            await db.sqlite_conn.execute(
                "CREATE UNIQUE INDEX IF NOT EXISTS uq_invoices_utr ON invoices (json_extract(data, '$.utrNumber')) WHERE json_extract(data, '$.utrNumber') IS NOT NULL"
            )
            await db.sqlite_conn.execute(
                "CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_orders_org_order ON payment_orders (organization_id, json_extract(data, '$.orderId'))"
            )
            await db.sqlite_conn.execute(
                "CREATE UNIQUE INDEX IF NOT EXISTS uq_invites_token ON invites (json_extract(data, '$.token'))"
            )
            await db.sqlite_conn.execute(
                "CREATE UNIQUE INDEX IF NOT EXISTS uq_custom_roles_org_name ON custom_roles (organization_id, json_extract(data, '$.name'))"
            )
            await db.sqlite_conn.commit()

    try:
        await db.organizations.update_many(
            {"plan": "FREE", "memberLimit": {"$lt": 10}},
            {"$set": {"memberLimit": 10, "taskLimit": 25, "vaultLimit": 5}},
        )
        await db.organizations.update_many(
            {"plan": "PRO", "memberLimit": {"$lt": 30}},
            {"$set": {"memberLimit": 30, "taskLimit": 150, "vaultLimit": 50}},
        )
    except Exception as exc:
        logger.warning("Failed syncing plan quotas: %s", exc)


async def close_database() -> None:
    global _db_instance
    if _db_instance is not None:
        if _db_instance.pool is not None:
            await _db_instance.pool.close()
        if _db_instance.sqlite_conn is not None:
            await _db_instance.sqlite_conn.close()
        _db_instance = None
