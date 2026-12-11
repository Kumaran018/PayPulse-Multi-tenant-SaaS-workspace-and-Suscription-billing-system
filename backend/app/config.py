from functools import lru_cache
from typing import List
from pydantic import AliasChoices, Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables or .env."""

    MONGO_URI: str = Field(
        default="mongodb://localhost:27017/paypulse",
        validation_alias=AliasChoices("MONGO_URI", "MONGO_URL"),
    )
    MONGO_DB_NAME: str = Field(
        default="paypulse",
        validation_alias=AliasChoices("MONGO_DB_NAME", "DB_NAME"),
    )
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


@lru_cache()
def get_settings() -> Settings:
    return Settings()
