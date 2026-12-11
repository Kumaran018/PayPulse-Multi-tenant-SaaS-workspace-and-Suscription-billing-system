from contextlib import asynccontextmanager
from datetime import datetime, timezone

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.database import close_database, ensure_indexes, get_client, get_database
from app.routers import (
    audit,
    auth,
    billing,
    developers,
    messages,
    tasks,
    team,
    transfers,
    vault,
    workspace,
    workspaces,
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    await ensure_indexes()
    yield
    await close_database()


settings = get_settings()

app = FastAPI(
    title="PayPulse API",
    description="Multi-Tenant SaaS Workspace & Subscription Billing System",
    version="2.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_origin_regex=(
        r"^https?://(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$"
        r"|^https://[a-z0-9-]+\.(vercel\.app|netlify\.app)$"
    ),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(workspace.router)
app.include_router(workspaces.router)
app.include_router(tasks.router)
app.include_router(team.router)
app.include_router(transfers.router)
app.include_router(messages.router)
app.include_router(vault.router)
app.include_router(audit.router)
app.include_router(billing.router)
app.include_router(developers.router)


@app.get("/api/health", tags=["Health"])
async def health_check():
    db_status = "unknown"
    gridfs_status = "unknown"
    try:
        client = get_client()
        await client.admin.command("ping")
        db_status = "connected"
        db = get_database()
        await db["transfers.files"].estimated_document_count()
        gridfs_status = "ready"
    except Exception:
        if db_status != "connected":
            db_status = "unreachable"
        gridfs_status = "unavailable"

    return {
        "status": "ok" if db_status == "connected" else "degraded",
        "service": "PayPulse API",
        "database": db_status,
        "gridfs": gridfs_status,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
