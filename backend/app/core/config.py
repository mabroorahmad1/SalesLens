from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import Field

_BACKEND_ENV_FILE = Path(__file__).resolve().parents[2] / ".env"


class Settings(BaseSettings):
    app_env: str = "development"
    log_level: str = "INFO"
    port: int = Field(default=8000, validation_alias="PORT")

    # MongoDB
    mongo_uri: str
    mongo_db: str = "sales_lens"

    # Security
    jwt_secret: str
    session_hours: int = 24

    # Domain Defaults
    business_timezone: str = "Asia/Karachi"
    currency: str = "USD"

    # Storage
    storage_backend: str = "local"
    upload_dir: str = "./data/uploads"
    max_file_bytes: int = 200 * 1024 * 1024  # 200 MB

    # Worker Settings
    chunk_size: int = 1000
    lease_seconds: int = 60
    heartbeat_seconds: int = 15
    max_attempts: int = 3
    max_stored_errors: int = 10000

    # Optional Admin CLI bootstrap
    admin_email: str | None = None
    admin_password: str | None = None

    # CORS
    cors_origins: str = "http://localhost:5173,http://localhost:3000,https://*.onrender.com"

    model_config = SettingsConfigDict(
        env_file=_BACKEND_ENV_FILE,
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origins_list(self) -> list[str]:
        raw = [o.strip() for o in self.cors_origins.split(",") if o.strip()]
        return raw if raw else ["*"]


settings = Settings()

