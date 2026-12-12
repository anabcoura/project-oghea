import base64
import re
import struct
from typing import Literal

from pydantic import BaseModel, Field, field_validator

UserRole = Literal["player", "master"]
AolStatus = Literal["online", "away", "offline"]

SAFE_LOCAL_AVATAR_RE = re.compile(r"^/xp/(avatars|icons)/[A-Za-z0-9_()\-]+\.(png|jpg|jpeg|gif|svg|webp)$")
SAFE_LOCAL_WALLPAPER_RE = re.compile(
    r"^/xp/(?:[A-Za-z0-9_()\-]+/)*[A-Za-z0-9_()\-]+\.(png|jpg|jpeg|gif|svg|webp)$"
)
SAFE_DISCORD_AVATAR_RE = re.compile(r"^https://cdn\.discordapp\.com/avatars/[0-9]+/[A-Za-z0-9_]+\.(png|webp|jpg)$")
DATA_PNG_PREFIX = "data:image/png;base64,"
MAX_AVATAR_DATA_URL_LEN = 48_000
MAX_WALLPAPER_BYTES = 500 * 1024
MAX_WALLPAPER_DATA_URL_LEN = 700_000
WALLPAPER_DATA_PREFIXES = (
    "data:image/jpeg;base64,",
    "data:image/png;base64,",
    "data:image/webp;base64,",
)
PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
SAFE_COLOR_RE = re.compile(r"^(transparent|#[0-9a-fA-F]{3,8})$")
SAFE_FONT_RE = re.compile(r"^[A-Za-z0-9 ,\-_'\\\"]{1,80}$")


def sanitize_wallpaper(value: str) -> str:
    """Allow only bundled /xp wallpapers or compressed JPEG/PNG/WebP data URLs up to 500 KB."""
    cleaned = (value or "").strip()
    if not cleaned:
        return ""
    if SAFE_LOCAL_WALLPAPER_RE.match(cleaned):
        return cleaned
    for prefix in WALLPAPER_DATA_PREFIXES:
        if not cleaned.startswith(prefix):
            continue
        if len(cleaned) > MAX_WALLPAPER_DATA_URL_LEN:
            raise ValueError("Papel de parede muito grande (limite de 500 KB).")
        try:
            raw = base64.b64decode(cleaned[len(prefix):], validate=True)
        except Exception as exc:
            raise ValueError("Formato base64 de papel de parede invalido.") from exc
        if len(raw) > MAX_WALLPAPER_BYTES:
            raise ValueError("Papel de parede muito grande (limite de 500 KB).")
        is_jpeg = raw[:3] == b"\xff\xd8\xff"
        is_png = raw[:8] == PNG_SIGNATURE
        is_webp = raw[:4] == b"RIFF" and raw[8:12] == b"WEBP"
        if not (is_jpeg or is_png or is_webp):
            raise ValueError("Arquivo de papel de parede invalido.")
        return cleaned
    raise ValueError(
        "Papel de parede invalido. Escolha um da galeria ou envie uma imagem pelo seletor."
    )


def sanitize_avatar_path(value: str) -> str:
    cleaned = (value or "").strip()
    if not cleaned:
        return "/xp/avatars/chess.png"
    if SAFE_LOCAL_AVATAR_RE.match(cleaned) or SAFE_DISCORD_AVATAR_RE.match(cleaned):
        return cleaned
    if cleaned.startswith(DATA_PNG_PREFIX):
        if len(cleaned) > MAX_AVATAR_DATA_URL_LEN:
            raise ValueError("Imagem de avatar muito grande (limite de 35 KB apos pixelizacao).")
        b64_part = cleaned[len(DATA_PNG_PREFIX):]
        try:
            raw = base64.b64decode(b64_part, validate=True)
        except Exception as exc:
            raise ValueError("Formato base64 de avatar invalido.") from exc
        if len(raw) < 24 or raw[:8] != PNG_SIGNATURE or raw[12:16] != b"IHDR":
            raise ValueError("Arquivo de avatar invalido: apenas PNG gerado pelo sistema e aceito.")
        width, height = struct.unpack(">II", raw[16:24])
        if width < 1 or height < 1 or width > 128 or height > 128:
            raise ValueError("Dimensoes de avatar invalidas (maximo 128x128 pixels).")
        return cleaned
    raise ValueError("Avatar invalido. Use um icone do sistema ou envie uma foto pelo seletor.")


class AuthConfigSchema(BaseModel):
    discordOAuthEnabled: bool
    allowDevLogin: bool


class DiscordSessionSchema(BaseModel):
    discordId: str
    discordUsername: str
    role: UserRole
    avatarUrl: str | None = None


class DevLoginRequest(BaseModel):
    discordHandle: str = Field(..., min_length=2, max_length=64)


class XpAccountCreateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=50)
    password: str = Field(default="", max_length=128)
    avatar: str = Field(default="/xp/avatars/chess.png", max_length=MAX_AVATAR_DATA_URL_LEN)

    @field_validator("avatar")
    @classmethod
    def validate_avatar(cls, v: str) -> str:
        return sanitize_avatar_path(v)


class XpAccountSchema(BaseModel):
    id: str
    ownerDiscordId: str
    name: str
    avatar: str
    role: UserRole
    isNpc: bool
    hasPassword: bool = False


class XpWallpaperSchema(BaseModel):
    wallpaper: str


class XpWallpaperUpdateRequest(BaseModel):
    wallpaper: str = Field(default="", max_length=MAX_WALLPAPER_DATA_URL_LEN)

    @field_validator("wallpaper")
    @classmethod
    def validate_wallpaper(cls, v: str) -> str:
        return sanitize_wallpaper(v)


class AolTextStyleSchema(BaseModel):
    textColor: str = Field(default="#000000", max_length=32)
    bgColor: str = Field(default="transparent", max_length=32)
    fontFamily: str = Field(default="Arial, sans-serif", max_length=80)
    bold: bool | None = None
    italic: bool | None = None
    underline: bool | None = None

    @field_validator("textColor")
    @classmethod
    def validate_text_color(cls, v: str) -> str:
        cleaned = (v or "").strip()
        return cleaned if SAFE_COLOR_RE.match(cleaned) else "#000000"

    @field_validator("bgColor")
    @classmethod
    def validate_bg_color(cls, v: str) -> str:
        cleaned = (v or "").strip()
        return cleaned if SAFE_COLOR_RE.match(cleaned) else "transparent"

    @field_validator("fontFamily")
    @classmethod
    def validate_font_family(cls, v: str) -> str:
        cleaned = (v or "").strip()
        return cleaned if SAFE_FONT_RE.match(cleaned) else "Tahoma, sans-serif"


class AolContactSchema(BaseModel):
    id: str
    ownerUserId: str | None = None
    name: str
    screenName: str
    category: str
    status: AolStatus
    isNpc: bool
    isPublic: bool = False
    isStarter: bool = False
    avatar: str
    location: str
    occupation: str
    memberSince: str
    awayMessage: str
    bio: str
    warnLevel: int
    blocked: bool = False
    buddyIds: list[str] = Field(default_factory=list)
    profileStyle: AolTextStyleSchema
    aiEnabled: bool
    aiSystemPrompt: str = ""
    aiReplies: list[str] = Field(default_factory=list)
    aiWarnReactions: list[str] = Field(default_factory=list)


class AolMessageSchema(BaseModel):
    id: str
    fromId: str
    fromName: str
    toId: str
    text: str
    timestamp: str
    style: AolTextStyleSchema | None = None


class AimStateResponse(BaseModel):
    contacts: list[AolContactSchema]
    messages: list[AolMessageSchema]


class AimSignInRequest(BaseModel):
    screenName: str = Field(..., min_length=1, max_length=60)
    password: str = Field(default="", max_length=128)


class AimSignInResponse(BaseModel):
    ok: bool
    error: str | None = None
    contact: AolContactSchema | None = None


class AimSignOutRequest(BaseModel):
    contactId: str | None = Field(default=None, max_length=80)


class AimRegisterRequest(BaseModel):
    ownerUserId: str = Field(..., min_length=1, max_length=80)
    name: str = Field(..., min_length=1, max_length=60)
    screenName: str = Field(..., min_length=1, max_length=40)
    password: str = Field(default="", max_length=128)
    avatar: str = Field(default="/xp/avatars/chess.png", max_length=MAX_AVATAR_DATA_URL_LEN)
    location: str = Field(default="Oghea", max_length=120)
    occupation: str = Field(default="Morador de Oghea", max_length=120)
    awayMessage: str = Field(default="", max_length=250)
    bio: str = Field(default="", max_length=600)
    profileStyle: AolTextStyleSchema = Field(default_factory=AolTextStyleSchema)
    initialBuddyIds: list[str] = Field(default_factory=list, max_length=50)

    @field_validator("avatar")
    @classmethod
    def validate_avatar(cls, v: str) -> str:
        return sanitize_avatar_path(v)


class AimBuddyAddRequest(BaseModel):
    ownerContactId: str = Field(..., min_length=1, max_length=80)
    targetScreenName: str = Field(..., min_length=1, max_length=60)


class AimBuddyRemoveRequest(BaseModel):
    ownerContactId: str = Field(..., min_length=1, max_length=80)
    targetContactId: str = Field(..., min_length=1, max_length=80)


class AimBuddyActionResponse(BaseModel):
    ok: bool
    error: str | None = None
    addedName: str | None = None


class AimProfileUpdateRequest(BaseModel):
    avatar: str | None = Field(default=None, max_length=MAX_AVATAR_DATA_URL_LEN)
    awayMessage: str | None = Field(default=None, max_length=250)
    location: str | None = Field(default=None, max_length=120)
    occupation: str | None = Field(default=None, max_length=120)
    bio: str | None = Field(default=None, max_length=600)
    status: AolStatus | None = None
    profileStyle: AolTextStyleSchema | None = None

    @field_validator("avatar")
    @classmethod
    def validate_avatar(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return sanitize_avatar_path(v)


class AimSendMessageRequest(BaseModel):
    fromId: str = Field(..., min_length=1, max_length=80)
    fromName: str = Field(default="", max_length=80)
    toId: str = Field(..., min_length=1, max_length=80)
    text: str = Field(..., min_length=1, max_length=1200)
    sentManuallyByMaster: bool = False
    style: AolTextStyleSchema | None = None


class AimWarnRequest(BaseModel):
    fromId: str = Field(..., min_length=1, max_length=80)
    fromName: str = Field(default="", max_length=80)
    targetId: str = Field(..., min_length=1, max_length=80)
    anonymous: bool = False


def _sanitize_str_list(items: list[str], max_item_len: int = 400) -> list[str]:
    cleaned: list[str] = []
    for item in items[:20]:
        s = (item or "").strip()
        if s:
            cleaned.append(s[:max_item_len])
    return cleaned


class NpcCreateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=60)
    screenName: str = Field(..., min_length=3, max_length=40)
    avatar: str = Field(default="/xp/icons/676(32x32).png", max_length=MAX_AVATAR_DATA_URL_LEN)
    category: str = Field(default="Contatos", max_length=50)
    status: AolStatus = "online"
    isPublic: bool = False
    isStarter: bool = False
    location: str = Field(default="Oghea", max_length=120)
    occupation: str = Field(default="Morador de Oghea", max_length=120)
    awayMessage: str = Field(default="", max_length=250)
    bio: str = Field(default="", max_length=600)
    profileStyle: AolTextStyleSchema = Field(default_factory=AolTextStyleSchema)
    initialBuddyIds: list[str] = Field(default_factory=list, max_length=50)
    aiEnabled: bool = True
    aiSystemPrompt: str = Field(default="", max_length=2000)
    aiReplies: list[str] = Field(default_factory=list, max_length=20)
    aiWarnReactions: list[str] = Field(default_factory=list, max_length=20)

    @field_validator("avatar")
    @classmethod
    def validate_avatar(cls, v: str) -> str:
        return sanitize_avatar_path(v)

    @field_validator("aiReplies", "aiWarnReactions")
    @classmethod
    def validate_lines(cls, v: list[str]) -> list[str]:
        return _sanitize_str_list(v)


class NpcUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=60)
    screenName: str | None = Field(default=None, min_length=3, max_length=40)
    avatar: str | None = Field(default=None, max_length=MAX_AVATAR_DATA_URL_LEN)
    category: str | None = Field(default=None, max_length=50)
    status: AolStatus | None = None
    isPublic: bool | None = None
    isStarter: bool | None = None
    location: str | None = Field(default=None, max_length=120)
    occupation: str | None = Field(default=None, max_length=120)
    awayMessage: str | None = Field(default=None, max_length=250)
    bio: str | None = Field(default=None, max_length=600)
    profileStyle: AolTextStyleSchema | None = None
    aiEnabled: bool | None = None
    aiSystemPrompt: str | None = Field(default=None, max_length=2000)
    aiReplies: list[str] | None = Field(default=None, max_length=20)
    aiWarnReactions: list[str] | None = Field(default=None, max_length=20)

    @field_validator("avatar")
    @classmethod
    def validate_avatar(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return sanitize_avatar_path(v)

    @field_validator("aiReplies", "aiWarnReactions")
    @classmethod
    def validate_lines(cls, v: list[str] | None) -> list[str] | None:
        if v is None:
            return None
        return _sanitize_str_list(v)
