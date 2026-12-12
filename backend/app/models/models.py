from datetime import datetime, timezone

from sqlalchemy import JSON, Boolean, DateTime, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class DiscordProfile(Base):
    """Latest known Discord identity (username & avatar) synced on every OAuth login."""

    __tablename__ = "discord_profiles"

    discord_id: Mapped[str] = mapped_column(String(80), primary_key=True)
    discord_username: Mapped[str] = mapped_column(String(80), index=True)
    avatar_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )


class XpAccount(Base):
    """Windows XP local account owned by an authenticated Discord user."""

    __tablename__ = "xp_accounts"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    owner_discord_id: Mapped[str] = mapped_column(String(80), index=True)
    name: Mapped[str] = mapped_column(String(80), unique=True, index=True)
    avatar: Mapped[str] = mapped_column(Text)
    wallpaper: Mapped[str] = mapped_column(Text, default="")
    role: Mapped[str] = mapped_column(String(20), default="player")
    is_npc: Mapped[bool] = mapped_column(Boolean, default=False)
    password: Mapped[str] = mapped_column(String(120), default="")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )


class AimContact(Base):
    """AIM user or NPC profile, buddy list, style preferences, and AI settings."""

    __tablename__ = "aim_contacts"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    owner_user_id: Mapped[str | None] = mapped_column(String(80), nullable=True)
    name: Mapped[str] = mapped_column(String(80))
    screen_name: Mapped[str] = mapped_column(String(80), unique=True, index=True)
    password: Mapped[str] = mapped_column(String(120), default="")
    category: Mapped[str] = mapped_column(String(50), default="Jogadores")
    status: Mapped[str] = mapped_column(String(20), default="online")
    is_npc: Mapped[bool] = mapped_column(Boolean, default=False)
    is_public: Mapped[bool] = mapped_column(Boolean, default=False)
    is_starter: Mapped[bool] = mapped_column(Boolean, default=False)
    avatar: Mapped[str] = mapped_column(Text, default="/xp/avatars/chess.png")
    location: Mapped[str] = mapped_column(String(160), default="Oghea")
    occupation: Mapped[str] = mapped_column(String(160), default="Morador de Oghea")
    member_since: Mapped[str] = mapped_column(String(80), default="Novembro de 2004")
    away_message: Mapped[str] = mapped_column(String(300), default="")
    bio: Mapped[str] = mapped_column(Text, default="")
    warn_level: Mapped[int] = mapped_column(Integer, default=0)
    blocked: Mapped[bool] = mapped_column(Boolean, default=False)
    blocked_ids: Mapped[list[str]] = mapped_column(JSON, default=list)
    buddy_ids: Mapped[list[str]] = mapped_column(JSON, default=list)
    profile_style: Mapped[dict] = mapped_column(JSON, default=dict)
    ai_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    ai_system_prompt: Mapped[str] = mapped_column(Text, default="")
    ai_replies: Mapped[list[str]] = mapped_column(JSON, default=list)
    ai_warn_reactions: Mapped[list[str]] = mapped_column(JSON, default=list)


class AimMessage(Base):
    """Persistent AIM instant message between two contacts."""

    __tablename__ = "aim_messages"

    id: Mapped[str] = mapped_column(String(100), primary_key=True)
    from_id: Mapped[str] = mapped_column(String(80), index=True)
    from_name: Mapped[str] = mapped_column(String(80))
    to_id: Mapped[str] = mapped_column(String(80), index=True)
    text: Mapped[str] = mapped_column(Text)
    timestamp: Mapped[str] = mapped_column(String(20))
    style: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    deleted_for: Mapped[list[str]] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), index=True
    )
