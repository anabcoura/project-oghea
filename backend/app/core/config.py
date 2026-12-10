from typing import Literal
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

INSECURE_DEFAULT_JWT_SECRET = "dev-insecure-secret-change-in-prod"


class Settings(BaseSettings):
    """Application settings loaded from environment variables or .env."""

    model_config = SettingsConfigDict(
        env_file=("../.env", ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    ENVIRONMENT: Literal["development", "production"] = "development"

    DATABASE_URL: str = "postgresql+psycopg://oghea:oghea123@db:5432/oghea_db"
    DB_SSL_REQUIRE: bool = False
    FRONTEND_URL: str = "http://localhost:5173"
    BACKEND_URL: str = "http://localhost:8000"

    JWT_SECRET: str = INSECURE_DEFAULT_JWT_SECRET
    COOKIE_SECURE: bool = False
    COOKIE_SAMESITE: Literal["lax", "strict", "none"] = "lax"
    COOKIE_DOMAIN: str = ""
    ALLOW_DEV_LOGIN: bool = True

    DISCORD_CLIENT_ID: str = ""
    DISCORD_CLIENT_SECRET: str = ""
    DISCORD_REDIRECT_URI: str = "http://localhost:8000/api/auth/discord/callback"

    MASTER_DISCORD_IDS: str = ""
    MASTER_DISCORD_USERNAMES: str = "fntsma"

    LLM_BASE_URL: str = "http://host.docker.internal:11434/v1"
    LLM_API_KEY: str = ""
    LLM_MODEL: str = "llama3.2"

    @property
    def is_production(self) -> bool:
        return self.ENVIRONMENT == "production"

    @property
    def normalized_database_url(self) -> str:
        """Normalize postgres:// or postgresql:// URLs to SQLAlchemy psycopg v3 format and enforce SSL when needed."""
        raw = self.DATABASE_URL.strip()
        if raw.startswith("postgres://"):
            raw = "postgresql+psycopg://" + raw.removeprefix("postgres://")
        elif raw.startswith("postgresql://"):
            raw = "postgresql+psycopg://" + raw.removeprefix("postgresql://")

        if not raw.startswith("postgresql"):
            return raw

        parts = urlsplit(raw)
        host = (parts.hostname or "").lower()
        is_remote_host = host not in {"db", "localhost", "127.0.0.1", "::1"}
        query = dict(parse_qsl(parts.query, keep_blank_values=True))

        if (self.is_production or self.DB_SSL_REQUIRE or "supabase.com" in host or "supabase.co" in host) and is_remote_host:
            query.setdefault("sslmode", "require")

        return urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(query), parts.fragment))

    @property
    def is_pooled_postgres(self) -> bool:
        """Detect Supabase Supavisor / PgBouncer transaction pooler endpoints."""
        parts = urlsplit(self.normalized_database_url)
        host = (parts.hostname or "").lower()
        return "pooler.supabase.com" in host or parts.port == 6543

    @property
    def discord_oauth_enabled(self) -> bool:
        return bool(self.DISCORD_CLIENT_ID.strip() and self.DISCORD_CLIENT_SECRET.strip())

    @property
    def master_id_set(self) -> set[str]:
        return {
            item.strip()
            for item in self.MASTER_DISCORD_IDS.split(",")
            if item.strip()
        }

    @property
    def master_username_set(self) -> set[str]:
        return {
            item.strip().lstrip("@").lower()
            for item in self.MASTER_DISCORD_USERNAMES.split(",")
            if item.strip()
        }

    @property
    def cors_origins(self) -> list[str]:
        origins = {
            origin.strip().rstrip("/")
            for origin in self.FRONTEND_URL.split(",")
            if origin.strip()
        }
        if not self.is_production:
            origins.add("http://localhost:5173")
            origins.add("http://127.0.0.1:5173")
        return sorted(origins)

    @model_validator(mode="after")
    def validate_production_security(self) -> "Settings":
        if not self.is_production:
            return self

        errors: list[str] = []
        if (
            not self.JWT_SECRET
            or self.JWT_SECRET == INSECURE_DEFAULT_JWT_SECRET
            or len(self.JWT_SECRET.strip()) < 32
        ):
            errors.append("JWT_SECRET deve ter pelo menos 32 caracteres aleatorios em producao.")

        if self.ALLOW_DEV_LOGIN:
            errors.append("ALLOW_DEV_LOGIN deve ser false em producao.")

        if not self.COOKIE_SECURE:
            errors.append("COOKIE_SECURE deve ser true em producao (HTTPS obrigatorio).")

        if any(
            not origin.startswith("https://")
            for origin in self.cors_origins
        ):
            errors.append("FRONTEND_URL deve usar exclusivamente https:// em producao.")

        if not self.discord_oauth_enabled:
            errors.append("DISCORD_CLIENT_ID e DISCORD_CLIENT_SECRET sao obrigatorios em producao.")

        if errors:
            raise ValueError("Falha de seguranca na configuracao de producao: " + " | ".join(errors))

        return self


settings = Settings()
