import hmac
import secrets
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.responses import RedirectResponse
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.security import (
    COOKIE_NAME,
    clear_session_cookie,
    create_session_token,
    decode_session_token,
    enforce_rate_limit,
    get_current_session,
    resolve_role,
    set_session_cookie,
)
from app.models.models import DiscordProfile
from app.routers.aim import sign_out_player_contacts_for_session
from app.schemas.schemas import AuthConfigSchema, DevLoginRequest, DiscordSessionSchema
from app.services.seed_service import ensure_master_xp_account

router = APIRouter(prefix="/api/auth", tags=["auth"])

OAUTH_STATE_COOKIE_NAME = "oghea_oauth_state"
DISCORD_AUTHORIZE_URL = "https://discord.com/api/oauth2/authorize"
DISCORD_TOKEN_URL = "https://discord.com/api/oauth2/token"
DISCORD_ME_URL = "https://discord.com/api/users/@me"


def upsert_discord_profile(
    db: Session,
    discord_id: str,
    discord_username: str,
    avatar_url: str | None,
) -> DiscordProfile:
    """Persist latest Discord handle and avatar so username changes propagate across sessions."""
    profile = (
        db.query(DiscordProfile)
        .filter(DiscordProfile.discord_id == discord_id)
        .first()
    )
    if profile:
        profile.discord_username = discord_username
        profile.avatar_url = avatar_url
    else:
        profile = DiscordProfile(
            discord_id=discord_id,
            discord_username=discord_username,
            avatar_url=avatar_url,
        )
        db.add(profile)
    db.commit()
    db.refresh(profile)
    return profile


@router.get("/config", response_model=AuthConfigSchema)
def get_auth_config() -> AuthConfigSchema:
    """Expose non-secret auth capabilities to the Frontend."""
    return AuthConfigSchema(
        discordOAuthEnabled=settings.discord_oauth_enabled,
        allowDevLogin=settings.ALLOW_DEV_LOGIN and not settings.is_production,
    )


@router.get("/discord/login")
def discord_login(request: Request) -> RedirectResponse:
    """Redirect the browser to Discord OAuth 2.0 authorization screen."""
    enforce_rate_limit(request, "discord_login", max_requests=15, window_seconds=60)
    if not settings.discord_oauth_enabled:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Discord OAuth nao configurado.",
        )

    state = secrets.token_urlsafe(32)
    params = urlencode(
        {
            "client_id": settings.DISCORD_CLIENT_ID,
            "redirect_uri": settings.DISCORD_REDIRECT_URI,
            "response_type": "code",
            "scope": "identify",
            "state": state,
        }
    )
    cookie_domain = settings.COOKIE_DOMAIN.strip() or None
    redirect = RedirectResponse(url=f"{DISCORD_AUTHORIZE_URL}?{params}")
    redirect.set_cookie(
        key=OAUTH_STATE_COOKIE_NAME,
        value=state,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
        domain=cookie_domain,
        max_age=300,
        path="/",
    )
    return redirect


@router.get("/discord/callback")
async def discord_callback(
    request: Request,
    code: str,
    state: str = "",
    db: Session = Depends(get_db),
) -> RedirectResponse:
    """Exchange Discord authorization code for user identity and set session cookie."""
    enforce_rate_limit(request, "discord_callback", max_requests=15, window_seconds=60)
    if not settings.discord_oauth_enabled:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Discord OAuth nao configurado.",
        )

    expected_state = request.cookies.get(OAUTH_STATE_COOKIE_NAME, "")
    if not state or not expected_state or not hmac.compare_digest(expected_state, state):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Estado OAuth invalido ou expirado. Tente entrar novamente.",
        )

    async with httpx.AsyncClient(timeout=15.0) as client:
        token_resp = await client.post(
            DISCORD_TOKEN_URL,
            data={
                "client_id": settings.DISCORD_CLIENT_ID,
                "client_secret": settings.DISCORD_CLIENT_SECRET,
                "grant_type": "authorization_code",
                "code": code,
                "redirect_uri": settings.DISCORD_REDIRECT_URI,
            },
            headers={"Content-Type": "application/x-www-form-urlencoded"},
        )
        if token_resp.status_code != 200:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Falha ao validar codigo OAuth do Discord.",
            )

        access_token = token_resp.json().get("access_token")
        me_resp = await client.get(
            DISCORD_ME_URL,
            headers={"Authorization": f"Bearer {access_token}"},
        )
        if me_resp.status_code != 200:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Falha ao obter perfil do Discord.",
            )

    discord_user = me_resp.json()
    discord_id = str(discord_user["id"])
    discord_username = str(discord_user.get("username", "jogador")).strip() or "jogador"
    avatar_hash = discord_user.get("avatar")
    avatar_url = (
        f"https://cdn.discordapp.com/avatars/{discord_id}/{avatar_hash}.png"
        if avatar_hash
        else None
    )

    upsert_discord_profile(db, discord_id, discord_username, avatar_url)
    role = resolve_role(discord_id, discord_username)
    if role == "master":
        ensure_master_xp_account(db, discord_id, discord_username, avatar_url)

    cookie_domain = settings.COOKIE_DOMAIN.strip() or None
    token = create_session_token(discord_id, discord_username, role, avatar_url)
    redirect = RedirectResponse(
        url=settings.FRONTEND_URL.split(",")[0].strip(),
        status_code=status.HTTP_302_FOUND,
    )
    set_session_cookie(redirect, token)
    redirect.delete_cookie(
        key=OAUTH_STATE_COOKIE_NAME,
        path="/",
        domain=cookie_domain,
        samesite=settings.COOKIE_SAMESITE,
        secure=settings.COOKIE_SECURE,
    )
    return redirect


@router.post("/dev-login", response_model=DiscordSessionSchema)
def dev_login(
    request: Request,
    payload: DevLoginRequest,
    response: Response,
    db: Session = Depends(get_db),
) -> DiscordSessionSchema:
    """Local development Discord login simulator (disabled in production or when ALLOW_DEV_LOGIN=false)."""
    enforce_rate_limit(request, "dev_login", max_requests=10, window_seconds=60)
    if settings.is_production or not settings.ALLOW_DEV_LOGIN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Login de desenvolvimento desativado em producao.",
        )

    clean = payload.discordHandle.strip().lstrip("@").lower()
    if len(clean) < 2:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Nome de usuario invalido.",
        )

    discord_id = f"discord-{clean}"
    upsert_discord_profile(db, discord_id, clean, None)
    role = resolve_role(discord_id, clean)
    if role == "master":
        ensure_master_xp_account(db, discord_id, clean)

    token = create_session_token(discord_id, clean, role, None)
    set_session_cookie(response, token)
    return DiscordSessionSchema(
        discordId=discord_id,
        discordUsername=clean,
        role=role,
        avatarUrl=None,
    )


@router.get("/me", response_model=DiscordSessionSchema)
def get_me(
    request: Request,
    response: Response,
    session: DiscordSessionSchema = Depends(get_current_session),
    db: Session = Depends(get_db),
) -> DiscordSessionSchema:
    """Return the authenticated Discord session and keep Master XP account & cookie synced."""
    if session.role == "master":
        ensure_master_xp_account(
            db,
            session.discordId,
            session.discordUsername,
            session.avatarUrl,
        )

    # Refresh cookie transparently if DiscordProfile had a newer username/avatar than the browser cookie
    if request.cookies.get("oghea_session"):
        refreshed = create_session_token(
            session.discordId,
            session.discordUsername,
            session.role,
            session.avatarUrl,
        )
        set_session_cookie(response, refreshed)

    return session


@router.post("/logout")
def logout(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> dict[str, bool]:
    """Mark any active player AIM contacts offline and clear the Discord session cookie."""
    token = request.cookies.get(COOKIE_NAME)
    if not token:
        auth_header = request.headers.get("Authorization", "")
        if auth_header.startswith("Bearer "):
            token = auth_header.removeprefix("Bearer ").strip()
    if token:
        session = decode_session_token(token)
        if session:
            sign_out_player_contacts_for_session(db, session)

    clear_session_cookie(response)
    return {"ok": True}
