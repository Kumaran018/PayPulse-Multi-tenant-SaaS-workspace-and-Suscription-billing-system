from functools import lru_cache
from typing import List
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse

from pydantic import AliasChoices, Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables or .env."""

    # Supabase PostgreSQL connection string (Transaction/Session Pooler or Direct URI)
    DATABASE_URL: str = Field(
        default="",
        validation_alias=AliasChoices("DATABASE_URL", "SUPABASE_DB_URL", "POSTGRES_URL"),
    )
    # Local fallback SQLite file when DATABASE_URL is not configured yet
    LOCAL_SQLITE_PATH: str = "paypulse_local.db"

    # Optional Supabase Storage credentials for binary file transfers bucket
    SUPABASE_URL: str = ""
    SUPABASE_SERVICE_ROLE_KEY: str = ""
    SUPABASE_STORAGE_BUCKET: str = "transfers"

    JWT_SECRET: str = "dev-insecure-secret-change-in-production"
    JWT_ALGORITHM: str = "HS256"
    JWT_EXPIRE_MINUTES: int = 1440
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    # Optional SMTP settings for real invite email delivery (e.g. Gmail App Password)
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM_EMAIL: str = ""
    SMTP_USE_TLS: bool = True
    FRONTEND_URL: str = "http://localhost:5173"

    # Merchant Direct UPI & Optional Razorpay credentials
    MERCHANT_UPI_ID: str = "YOUR_UPI_ID_HERE"
    MERCHANT_NAME: str = "PayPulse"
    RAZORPAY_KEY_ID: str = ""
    RAZORPAY_KEY_SECRET: str = ""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origins_list(self) -> List[str]:
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]

    @property
    def normalized_database_url(self) -> str:
        raw = (self.DATABASE_URL or "").strip()
        if not raw:
            return ""
        if raw.startswith("postgres://"):
            raw = "postgresql://" + raw[len("postgres://") :]
        parsed = urlparse(raw)
        if parsed.query:
            filtered_qs = [
                (k, v)
                for k, v in parse_qsl(parsed.query, keep_blank_values=True)
                if k.lower() not in {"pgbouncer", "connection_limit", "pool_timeout"}
            ]
            raw = urlunparse(parsed._replace(query=urlencode(filtered_qs)))
        return raw

    @property
    def is_postgres(self) -> bool:
        return self.normalized_database_url.startswith("postgresql://")

    @property
    def has_supabase_storage(self) -> bool:
        return bool(self.SUPABASE_URL.strip() and self.SUPABASE_SERVICE_ROLE_KEY.strip())


@lru_cache()
def get_settings() -> Settings:
    return Settings()
