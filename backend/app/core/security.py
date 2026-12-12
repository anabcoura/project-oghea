from collections import defaultdict, deque
import hashlib
import hmac
import secrets
import time
from datetime import datetime, timedelta, timezone
from urllib.parse import urlsplit

import jwt
from fastapi import Depends, HTTPException, Request, Response, WebSocket, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.models.models import DiscordProfile
from app.schemas.schemas import DiscordSessionSchema

COOKIE_NAME = "oghea_session"
JWT_ALGORITHM = "HS256"
SESSION_TTL_DAYS = 7
MAX_RATE_LIMIT_BUCKETS = 10_000


def resolve_role(discord_id: str, discord_username: str) -> str:
    """
    Resolve whether an authenticated Discord account is a Master or Player.
    In production, Master elevation relies strictly on immutable Discord Snowflake IDs
    (preventing privilege escalation via Discord username changes).
    """
    if discord_id in settings.master_id_set:
        return "master"
    if (
        not settings.is_production
        and discord_username.strip().lstrip("@").lower() in settings.master_username_set
    ):
        return "master"
    return "player"


class SlidingWindowRateLimiter:
    """In-memory sliding-window rate limiter to protect auth, passwords, and LLM calls."""

    def __init__(self) -> None:
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._last_cleanup = time.monotonic()

    def check(self, key: str, max_requests: int, window_seconds: int) -> None:
        now = time.monotonic()
        if now - self._last_cleanup > 300 or len(self._hits) > MAX_RATE_LIMIT_BUCKETS:
            stale_cutoff = now - 3600
            stale_keys = [
                k for k, q in self._hits.items() if not q or q[-1] < stale_cutoff
            ]
            for k in stale_keys:
                self._hits.pop(k, None)
            if len(self._hits) > MAX_RATE_LIMIT_BUCKETS:
                # Evict oldest buckets to prevent unbounded memory growth under IP-spray DoS
                overflow = len(self._hits) - MAX_RATE_LIMIT_BUCKETS
                for k in list(self._hits.keys())[:overflow]:
                    self._hits.pop(k, None)
            self._last_cleanup = now

        bucket = self._hits[key]
        cutoff = now - window_seconds
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()

        if len(bucket) >= max_requests:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Muitas requisicoes em pouco tempo. Aguarde alguns segundos e tente novamente.",
            )
        bucket.append(now)


rate_limiter = SlidingWindowRateLimiter()


def get_client_ip(request: Request) -> str:
    """
    Extract client IP safely without trusting attacker-spoofable leftmost X-Forwarded-For values.
    In production behind Cloudflare, prefer CF-Connecting-IP; otherwise use the direct peer IP
    or the rightmost proxy-appended X-Forwarded-For hop.
    """
    cf_ip = request.headers.get("cf-connecting-ip", "").strip()
    if settings.is_production and cf_ip:
        return cf_ip[:64]

    peer_ip = request.client.host if request.client else ""
    forwarded = request.headers.get("x-forwarded-for", "")
    if settings.is_production and forwarded:
        hops = [hop.strip() for hop in forwarded.split(",") if hop.strip()]
        if hops:
            return hops[-1][:64]

    return (peer_ip or "unknown")[:64]


def enforce_rate_limit(
    request: Request,
    scope: str,
    max_requests: int,
    window_seconds: int,
    subject: str | None = None,
) -> None:
    identifier = subject or get_client_ip(request)
    rate_limiter.check(f"{scope}:{identifier}", max_requests, window_seconds)


def normalize_origin(url_value: str) -> str:
    parts = urlsplit(url_value.strip())
    if not parts.scheme or not parts.netloc:
        return ""
    return f"{parts.scheme.lower()}://{parts.netloc.lower()}"


def is_allowed_origin(origin_or_referer: str) -> bool:
    normalized = normalize_origin(origin_or_referer)
    if not normalized:
        return False
    allowed = {normalize_origin(o) for o in settings.cors_origins}
    return normalized in allowed


def is_valid_ws_origin(websocket: WebSocket) -> bool:
    origin = websocket.headers.get("origin", "")
    if not origin:
        return not settings.is_production
    return is_allowed_origin(origin)


def hash_password(plain: str) -> str:
    """Hash an optional character/AIM password using salted scrypt."""
    if not plain:
        return ""
    salt_hex = secrets.token_hex(16)
    dk = hashlib.scrypt(
        plain.encode("utf-8"),
        salt=bytes.fromhex(salt_hex),
        n=16384,
        r=8,
        p=1,
        dklen=32,
    )
    return f"scrypt${salt_hex}${dk.hex()}"


def verify_password(plain: str, stored: str) -> bool:
    """Verify a plaintext password against a salted scrypt hash."""
    if not stored:
        return True
    if not stored.startswith("scrypt$"):
        return False
    try:
        _, salt_hex, hash_hex = stored.split("$", 2)
        dk = hashlib.scrypt(
            plain.encode("utf-8"),
            salt=bytes.fromhex(salt_hex),
            n=16384,
            r=8,
            p=1,
            dklen=32,
        )
        return hmac.compare_digest(dk.hex(), hash_hex)
    except ValueError:
        return False


def create_session_token(
    discord_id: str,
    discord_username: str,
    role: str,
    avatar_url: str | None = None,
) -> str:
    """Create a signed JWT session token for an authenticated Discord user."""
    now = datetime.now(timezone.utc)
    payload = {
        "sub": discord_id,
        "discordUsername": discord_username,
        "role": role,
        "avatarUrl": avatar_url,
        "iat": now,
        "exp": now + timedelta(days=SESSION_TTL_DAYS),
    }
    return jwt.encode(payload, settings.JWT_SECRET, algorithm=JWT_ALGORITHM)


def decode_session_token(token: str) -> DiscordSessionSchema | None:
    """Decode and validate a JWT session token, re-verifying Master role dynamically."""
    try:
        payload = jwt.decode(token, settings.JWT_SECRET, algorithms=[JWT_ALGORITHM])
        discord_id = str(payload["sub"])
        discord_username = str(payload["discordUsername"])
        token_role = str(payload["role"])
        computed_role = resolve_role(discord_id, discord_username)
        effective_role = (
            computed_role
            if settings.is_production
            else ("master" if "master" in {token_role, computed_role} else "player")
        )
        return DiscordSessionSchema(
            discordId=discord_id,
            discordUsername=discord_username,
            role=effective_role,  # type: ignore[arg-type]
            avatarUrl=payload.get("avatarUrl"),
        )
    except (jwt.PyJWTError, KeyError, ValueError):
        return None


def _cookie_domain() -> str | None:
    cleaned = settings.COOKIE_DOMAIN.strip()
    return cleaned or None


def set_session_cookie(response: Response, token: str) -> None:
    """Attach the signed HttpOnly session cookie to the HTTP response."""
    response.set_cookie(
        key=COOKIE_NAME,
        value=token,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
        domain=_cookie_domain(),
        max_age=SESSION_TTL_DAYS * 24 * 60 * 60,
        path="/",
    )


def clear_session_cookie(response: Response) -> None:
    """Remove the HttpOnly session cookie."""
    response.delete_cookie(
        key=COOKIE_NAME,
        path="/",
        domain=_cookie_domain(),
        samesite=settings.COOKIE_SAMESITE,
        secure=settings.COOKIE_SECURE,
    )


def get_current_session(
    request: Request,
    db: Session = Depends(get_db),
) -> DiscordSessionSchema:
    """FastAPI dependency that extracts, verifies, and overlays latest Discord profile identity."""
    token = request.cookies.get(COOKIE_NAME)
    if not token:
        auth_header = request.headers.get("Authorization", "")
        if auth_header.startswith("Bearer "):
            token = auth_header.removeprefix("Bearer ").strip()

    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Sessao Discord nao autenticada.",
        )

    session = decode_session_token(token)
    if not session:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Sessao invalida ou expirada.",
        )

    profile = (
        db.query(DiscordProfile)
        .filter(DiscordProfile.discord_id == session.discordId)
        .first()
    )
    if profile:
        latest_username = profile.discord_username or session.discordUsername
        latest_avatar = (
            profile.avatar_url if profile.avatar_url is not None else session.avatarUrl
        )
        computed_role = resolve_role(session.discordId, latest_username)
        effective_role = (
            computed_role
            if settings.is_production
            else ("master" if "master" in {session.role, computed_role} else "player")
        )
        session = DiscordSessionSchema(
            discordId=session.discordId,
            discordUsername=latest_username,
            role=effective_role,  # type: ignore[arg-type]
            avatarUrl=latest_avatar,
        )

    return session


def require_master(
    session: DiscordSessionSchema = Depends(get_current_session),
) -> DiscordSessionSchema:
    """FastAPI dependency enforcing Master role access."""
    if session.role != "master":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Acesso restrito ao Mestre.",
        )
    return session
