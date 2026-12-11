import secrets
import time

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import (
    enforce_rate_limit,
    get_current_session,
    hash_password,
    verify_password,
)
from app.models.models import XpAccount
from app.schemas.schemas import (
    DiscordSessionSchema,
    XpAccountCreateRequest,
    XpAccountSchema,
    XpWallpaperSchema,
    XpWallpaperUpdateRequest,
)

router = APIRouter(prefix="/api/xp-accounts", tags=["xp-accounts"])

MAX_PLAYER_ACCOUNTS_PER_USER = 5


class VerifyPasswordRequest(BaseModel):
    password: str = Field(default="", max_length=128)


def to_xp_schema(acc: XpAccount) -> XpAccountSchema:
    return XpAccountSchema(
        id=acc.id,
        ownerDiscordId=acc.owner_discord_id,
        name=acc.name,
        avatar=acc.avatar,
        role=acc.role,  # type: ignore[arg-type]
        isNpc=acc.is_npc,
        hasPassword=bool(acc.password),
    )


def get_owned_account(
    db: Session,
    session: DiscordSessionSchema,
    account_id: str,
) -> XpAccount:
    """Fetch an XP account only when it belongs to the authenticated Discord user."""
    acc = (
        db.query(XpAccount)
        .filter(
            XpAccount.id == account_id,
            XpAccount.owner_discord_id == session.discordId,
        )
        .first()
    )
    if not acc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conta nao encontrada.",
        )
    return acc


@router.get("", response_model=list[XpAccountSchema])
def list_my_xp_accounts(
    session: DiscordSessionSchema = Depends(get_current_session),
    db: Session = Depends(get_db),
) -> list[XpAccountSchema]:
    """Return ONLY the Windows XP accounts owned by the authenticated Discord user."""
    accounts = (
        db.query(XpAccount)
        .filter(
            XpAccount.owner_discord_id == session.discordId,
            XpAccount.role == session.role,
        )
        .order_by(XpAccount.created_at.asc())
        .all()
    )
    return [to_xp_schema(acc) for acc in accounts]


@router.post("", response_model=XpAccountSchema, status_code=status.HTTP_201_CREATED)
def create_xp_account(
    request: Request,
    payload: XpAccountCreateRequest,
    session: DiscordSessionSchema = Depends(get_current_session),
    db: Session = Depends(get_db),
) -> XpAccountSchema:
    """Create a new Windows XP player account bound to the authenticated Discord user."""
    enforce_rate_limit(
        request,
        "xp_create",
        max_requests=6,
        window_seconds=60,
        subject=session.discordId,
    )
    clean_name = payload.name.strip()
    if len(clean_name) < 2:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Digite um nome de usuario com pelo menos 2 caracteres.",
        )

    owned_count = (
        db.query(XpAccount)
        .filter(
            XpAccount.owner_discord_id == session.discordId,
            XpAccount.role == "player",
        )
        .count()
    )
    if owned_count >= MAX_PLAYER_ACCOUNTS_PER_USER:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Limite de {MAX_PLAYER_ACCOUNTS_PER_USER} personagens por conta Discord atingido.",
        )

    existing = db.query(XpAccount).filter(XpAccount.name.ilike(clean_name)).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Ja existe uma conta de personagem com este nome no sistema.",
        )

    account = XpAccount(
        id=f"player-{int(time.time() * 1000)}-{secrets.token_hex(3)}",
        owner_discord_id=session.discordId,
        name=clean_name,
        avatar=payload.avatar or "/xp/avatars/chess.png",
        role="player",
        is_npc=False,
        password=hash_password(payload.password.strip()),
    )
    db.add(account)
    db.commit()
    db.refresh(account)
    return to_xp_schema(account)


@router.post("/{account_id}/verify")
def verify_xp_account_password(
    account_id: str,
    request: Request,
    payload: VerifyPasswordRequest,
    session: DiscordSessionSchema = Depends(get_current_session),
    db: Session = Depends(get_db),
) -> dict[str, bool]:
    """Verify the optional local Windows XP account password for the owner."""
    enforce_rate_limit(
        request,
        "xp_verify_pwd",
        max_requests=10,
        window_seconds=60,
        subject=f"{session.discordId}:{account_id}",
    )
    acc = get_owned_account(db, session, account_id)
    return {"ok": verify_password(payload.password, acc.password)}


@router.get("/{account_id}/wallpaper", response_model=XpWallpaperSchema)
def get_xp_wallpaper(
    account_id: str,
    session: DiscordSessionSchema = Depends(get_current_session),
    db: Session = Depends(get_db),
) -> XpWallpaperSchema:
    """Return the wallpaper chosen for this Windows XP character."""
    acc = get_owned_account(db, session, account_id)
    return XpWallpaperSchema(wallpaper=acc.wallpaper or "")


@router.patch("/{account_id}/wallpaper", response_model=XpWallpaperSchema)
def update_xp_wallpaper(
    account_id: str,
    request: Request,
    payload: XpWallpaperUpdateRequest,
    session: DiscordSessionSchema = Depends(get_current_session),
    db: Session = Depends(get_db),
) -> XpWallpaperSchema:
    """Persist a gallery or browser-compressed wallpaper for this XP character."""
    enforce_rate_limit(
        request,
        "xp_wallpaper",
        max_requests=30,
        window_seconds=60,
        subject=f"{session.discordId}:{account_id}",
    )
    acc = get_owned_account(db, session, account_id)
    acc.wallpaper = payload.wallpaper
    db.commit()
    db.refresh(acc)
    return XpWallpaperSchema(wallpaper=acc.wallpaper or "")
