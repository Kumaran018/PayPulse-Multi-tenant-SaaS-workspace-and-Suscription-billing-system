from datetime import datetime, timedelta, timezone
from typing import Any, Callable, Dict, Optional

import bcrypt
from bson import ObjectId
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from motor.motor_asyncio import AsyncIOMotorDatabase
from passlib.context import CryptContext

from app.config import get_settings
from app.database import get_db
from app.models import MANAGEMENT_ROLES

security = HTTPBearer(auto_error=False)
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


def hash_password(password: str) -> str:
    try:
        return pwd_context.hash(password)
    except Exception:
        salt = bcrypt.gensalt()
        return bcrypt.hashpw(password.encode("utf-8"), salt).decode("utf-8")


def verify_password(plain_password: str, password_hash: str) -> bool:
    try:
        return pwd_context.verify(plain_password, password_hash)
    except Exception:
        return bcrypt.checkpw(
            plain_password.encode("utf-8"),
            password_hash.encode("utf-8"),
        )


def create_access_token(
    user_id: str,
    organization_id: str,
    role: str,
    email: str,
) -> str:
    settings = get_settings()
    expire = datetime.now(timezone.utc) + timedelta(minutes=settings.JWT_EXPIRE_MINUTES)
    payload = {
        "sub": user_id,
        "organizationId": organization_id,
        "role": role,
        "email": email,
        "exp": expire,
    }
    return jwt.encode(payload, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)


def parse_object_id(value: str, label: str = "ID") -> ObjectId:
    if not ObjectId.is_valid(value):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid {label}",
        )
    return ObjectId(value)


async def ensure_membership(
    db: AsyncIOMotorDatabase,
    user_id: str,
    organization_id: str,
    role: str,
) -> Dict[str, Any]:
    existing = await db.memberships.find_one(
        {"userId": user_id, "organizationId": organization_id}
    )
    if existing:
        return existing
    doc = {
        "userId": user_id,
        "organizationId": organization_id,
        "role": role,
        "createdAt": datetime.now(timezone.utc),
    }
    try:
        await db.memberships.insert_one(doc)
    except Exception:
        existing = await db.memberships.find_one(
            {"userId": user_id, "organizationId": organization_id}
        )
        if existing:
            return existing
    return doc


async def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Dict[str, Any]:
    if credentials is None or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication credentials were not provided",
        )

    settings = get_settings()
    token = credentials.credentials
    try:
        payload = jwt.decode(
            token,
            settings.JWT_SECRET,
            algorithms=[settings.JWT_ALGORITHM],
        )
        user_id = payload.get("sub")
        organization_id = payload.get("organizationId")
        if not user_id or not organization_id:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid authentication token payload",
            )
    except JWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication token",
        )

    if not ObjectId.is_valid(user_id) or not ObjectId.is_valid(organization_id):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Malformed identity in authentication token",
        )

    user_doc = await db.users.find_one({"_id": ObjectId(user_id)})
    if not user_doc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account not found",
        )

    # Verify membership in the active organizationId (with seamless legacy backfill)
    membership = await db.memberships.find_one(
        {"userId": user_id, "organizationId": organization_id}
    )
    if not membership:
        if user_doc.get("organizationId") == organization_id:
            membership = await ensure_membership(
                db, user_id, organization_id, user_doc["role"]
            )
        else:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="User does not belong to this workspace",
            )

    org_doc = await db.organizations.find_one({"_id": ObjectId(organization_id)})
    if not org_doc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Organization workspace not found",
        )

    role = membership["role"]
    is_management = role in MANAGEMENT_ROLES
    if not is_management:
        custom_role = await db.custom_roles.find_one(
            {"organizationId": organization_id, "name": role}
        )
        if custom_role and custom_role.get("accessLevel") == "Management":
            is_management = True

    return {
        "id": str(user_doc["_id"]),
        "name": user_doc["name"],
        "email": user_doc["email"],
        "organizationId": organization_id,
        "role": role,
        "isManagement": is_management,
        "organization": org_doc,
    }


async def get_optional_user(
    credentials: HTTPAuthorizationCredentials = Depends(security),
    db: AsyncIOMotorDatabase = Depends(get_db),
) -> Optional[Dict[str, Any]]:
    if credentials is None or not credentials.credentials:
        return None
    try:
        return await get_current_user(credentials, db)
    except HTTPException:
        return None


def require_roles(*allowed_roles: str) -> Callable:
    async def role_checker(
        current_user: Dict[str, Any] = Depends(get_current_user),
    ) -> Dict[str, Any]:
        if current_user["role"] not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={
                    "code": "FORBIDDEN_ROLE",
                    "message": f"Action requires one of the following roles: {', '.join(allowed_roles)}",
                },
            )
        return current_user

    return role_checker


async def require_management(
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    if not current_user.get("isManagement"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "FORBIDDEN_ROLE",
                "message": "Action requires a Management-level workspace role.",
            },
        )
    return current_user
