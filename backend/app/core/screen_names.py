"""Regras de Screen Name do AOL Instant Messenger de Oghea."""

import re
import unicodedata

SCREEN_NAME_MIN_LENGTH = 3
SCREEN_NAME_MAX_LENGTH = 20
SCREEN_NAME_RE = re.compile(r"^[a-z0-9_]+$")

# Nomes que poderiam se passar por identidades do sistema. Jogadores nao podem usa-los.
RESERVED_SCREEN_NAMES = frozenset(
    {
        "admin",
        "administrador",
        "administrator",
        "aim",
        "aim_official",
        "aim_system",
        "aimsystem",
        "ajuda",
        "aol",
        "aol_official",
        "aol_system",
        "aolsystem",
        "atendimento",
        "help",
        "master",
        "mestre",
        "moderador",
        "moderator",
        "npc",
        "oficial",
        "official",
        "oghea",
        "postmaster",
        "root",
        "seguranca",
        "security",
        "sistema",
        "staff",
        "suporte",
        "system",
        "warn",
        "warning",
        "webmaster",
    }
)


def normalize_screen_name(raw: str) -> str:
    """Remove acentos, converte para minusculas e troca espacos por underscore."""
    decomposed = unicodedata.normalize("NFKD", raw or "")
    without_accents = "".join(
        char for char in decomposed if not unicodedata.combining(char)
    )
    lowered = without_accents.strip().lower()
    underscored = re.sub(r"\s+", "_", lowered)
    return re.sub(r"_+", "_", underscored).strip("_")


def validate_player_screen_name(raw: str) -> tuple[str, str | None]:
    """Normaliza e valida o Screen Name de um jogador.

    Retorna (nome_normalizado, erro). Quando erro e None, o nome pode ser usado.
    """
    normalized = normalize_screen_name(raw)
    if not normalized:
        return normalized, "Digite o Screen Name desejado."
    if len(normalized) < SCREEN_NAME_MIN_LENGTH:
        return (
            normalized,
            f"O Screen Name precisa ter pelo menos {SCREEN_NAME_MIN_LENGTH} caracteres.",
        )
    if len(normalized) > SCREEN_NAME_MAX_LENGTH:
        return (
            normalized,
            f"O Screen Name pode ter no maximo {SCREEN_NAME_MAX_LENGTH} caracteres.",
        )
    if not SCREEN_NAME_RE.fullmatch(normalized):
        return normalized, "Use apenas letras sem acento, numeros e _ (underline)."
    if not any(char.isalpha() for char in normalized):
        return normalized, "O Screen Name precisa conter pelo menos uma letra."
    if normalized in RESERVED_SCREEN_NAMES:
        return (
            normalized,
            f'O Screen Name "{normalized}" e reservado. Escolha outro.',
        )
    return normalized, None


def sanitize_master_screen_name(raw: str) -> str:
    """Formato livre para NPCs/Mestre: preserva caixa e acentos, so ajusta espacos."""
    return re.sub(r"\s+", "_", (raw or "").strip()).strip("_")
