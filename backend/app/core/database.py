from collections.abc import Generator

from sqlalchemy import create_engine, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import settings

db_url = settings.normalized_database_url
is_sqlite = db_url.startswith("sqlite")
is_postgres = db_url.startswith("postgresql")

connect_args: dict[str, object] = {}
engine_kwargs: dict[str, object] = {"pool_pre_ping": True}

if is_sqlite:
    connect_args["check_same_thread"] = False
elif is_postgres:
    engine_kwargs["pool_recycle"] = 300
    engine_kwargs["pool_size"] = 5
    engine_kwargs["max_overflow"] = 10
    if settings.is_pooled_postgres:
        # Disable server-side prepared statements when behind Supabase Supavisor / PgBouncer
        connect_args["prepare_threshold"] = None

engine = create_engine(
    db_url,
    connect_args=connect_args,
    **engine_kwargs,
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    """Base declarative class for all SQLAlchemy ORM models."""


PROTECTED_TABLES = ("discord_profiles", "xp_accounts", "aim_contacts", "aim_messages")


def harden_database_security() -> None:
    """
    Apply non-destructive column migrations and lock down PostgreSQL / Supabase tables:
    - Enable Row Level Security (RLS) on all application tables so Supabase PostgREST
      never exposes user data publicly.
    - Revoke table privileges from PUBLIC, anon, and authenticated roles.
    """
    if not is_postgres:
        return

    with engine.begin() as conn:
        conn.execute(
            text(
                "ALTER TABLE IF EXISTS xp_accounts "
                "ALTER COLUMN avatar TYPE TEXT"
            )
        )
        conn.execute(
            text(
                "ALTER TABLE IF EXISTS aim_contacts "
                "ALTER COLUMN avatar TYPE TEXT"
            )
        )
        conn.execute(
            text(
                "ALTER TABLE IF EXISTS aim_contacts "
                "ADD COLUMN IF NOT EXISTS blocked_ids JSON DEFAULT '[]'::json"
            )
        )
        conn.execute(
            text(
                "ALTER TABLE IF EXISTS aim_contacts "
                "ADD COLUMN IF NOT EXISTS is_public BOOLEAN NOT NULL DEFAULT FALSE"
            )
        )
        conn.execute(
            text(
                "ALTER TABLE IF EXISTS aim_contacts "
                "ADD COLUMN IF NOT EXISTS is_starter BOOLEAN NOT NULL DEFAULT FALSE"
            )
        )
        conn.execute(
            text(
                "ALTER TABLE IF EXISTS xp_accounts "
                "ADD COLUMN IF NOT EXISTS wallpaper TEXT NOT NULL DEFAULT ''"
            )
        )
        conn.execute(
            text(
                "ALTER TABLE IF EXISTS aim_messages "
                "ADD COLUMN IF NOT EXISTS deleted_for JSON DEFAULT '[]'::json"
            )
        )

        for table_name in PROTECTED_TABLES:
            conn.execute(
                text(f"ALTER TABLE IF EXISTS {table_name} ENABLE ROW LEVEL SECURITY")
            )
            conn.execute(
                text(f"REVOKE ALL ON TABLE {table_name} FROM PUBLIC")
            )

        conn.execute(
            text(
                """
                DO $$
                BEGIN
                    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
                        REVOKE ALL ON TABLE discord_profiles, xp_accounts, aim_contacts, aim_messages FROM anon;
                    END IF;
                    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
                        REVOKE ALL ON TABLE discord_profiles, xp_accounts, aim_contacts, aim_messages FROM authenticated;
                    END IF;
                END
                $$;
                """
            )
        )


def get_db() -> Generator[Session, None, None]:
    """Yield a database session and ensure it is closed after the request."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
