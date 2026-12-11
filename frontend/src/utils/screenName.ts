export const SCREEN_NAME_MIN_LENGTH = 3;
export const SCREEN_NAME_MAX_LENGTH = 20;

// Precisa espelhar backend/app/core/screen_names.py
export const RESERVED_SCREEN_NAMES = new Set([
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
]);

/** Normaliza o que o jogador digita: sem acentos, minusculo e com _ no lugar de espacos. */
export function normalizeScreenNameInput(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, "_")
    .replace(/[^a-z0-9_]/g, "")
    .replace(/_+/g, "_")
    .slice(0, SCREEN_NAME_MAX_LENGTH);
}

/** Normalizacao final usada para comparar e salvar (remove _ das pontas). */
export function normalizeScreenName(value: string): string {
  return normalizeScreenNameInput(value).replace(/^_+|_+$/g, "");
}

export function sanitizeMasterScreenName(value: string): string {
  return value.trim().replace(/\s+/g, "_").replace(/^_+|_+$/g, "");
}

export interface ScreenNameValidation {
  normalized: string;
  error: string | null;
}

export function validatePlayerScreenName(value: string): ScreenNameValidation {
  const normalized = normalizeScreenName(value);
  if (!normalized) {
    return { normalized, error: "Digite o Screen Name desejado." };
  }
  if (normalized.length < SCREEN_NAME_MIN_LENGTH) {
    return {
      normalized,
      error: `O Screen Name precisa ter pelo menos ${SCREEN_NAME_MIN_LENGTH} caracteres.`,
    };
  }
  if (normalized.length > SCREEN_NAME_MAX_LENGTH) {
    return {
      normalized,
      error: `O Screen Name pode ter no maximo ${SCREEN_NAME_MAX_LENGTH} caracteres.`,
    };
  }
  if (!/^[a-z0-9_]+$/.test(normalized)) {
    return {
      normalized,
      error: "Use apenas letras sem acento, numeros e _ (underline).",
    };
  }
  if (!/[a-z]/.test(normalized)) {
    return {
      normalized,
      error: "O Screen Name precisa conter pelo menos uma letra.",
    };
  }
  if (RESERVED_SCREEN_NAMES.has(normalized)) {
    return {
      normalized,
      error: `O Screen Name "${normalized}" e reservado. Escolha outro.`,
    };
  }
  return { normalized, error: null };
}

/** Gera uma sugestao de Screen Name que cabe no limite de 20 caracteres. */
export function buildSuggestedScreenName(displayName: string): string {
  const suffix = "_2004";
  let base = normalizeScreenName(displayName);
  if (!/[a-z]/.test(base)) base = base ? `agente_${base}` : "agente";
  const maxBase = SCREEN_NAME_MAX_LENGTH - suffix.length;
  base = base.slice(0, maxBase).replace(/_+$/g, "");
  return `${base}${suffix}`;
}
