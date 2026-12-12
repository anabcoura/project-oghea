import { create } from "zustand";
import { API_BASE_URL, apiFetch } from "../services/api";

export type UserRole = "player" | "master";

export interface DiscordSession {
  discordId: string;
  discordUsername: string;
  role: UserRole;
  avatarUrl?: string | null;
}

export interface UserProfile {
  id: string;
  ownerDiscordId: string;
  name: string;
  avatar: string;
  role: UserRole;
  isNpc: boolean;
  password?: string;
  hasPassword?: boolean;
}

export const XP_AVATAR_OPTIONS = [
  { id: "chess", label: "Peça de Xadrez", src: "/xp/avatars/chess.png" },
  { id: "computer", label: "Computador", src: "/xp/icons/676(32x32).png" },
  { id: "explorer", label: "Internet", src: "/xp/icons/ie.png" },
  { id: "music", label: "Música", src: "/xp/icons/550(32x32).png" },
  { id: "pictures", label: "Fotos", src: "/xp/icons/307(32x32).png" },
  { id: "cards", label: "Cartas", src: "/xp/icons/solitaire.png" },
  { id: "pinball", label: "Pinball", src: "/xp/icons/pinball.png" },
  { id: "winamp", label: "Winamp", src: "/xp/icons/winamp.png" },
];

const INITIAL_ACCOUNTS: UserProfile[] = [
  {
    id: "1",
    ownerDiscordId: "discord-teste",
    name: "teste",
    avatar: "/xp/avatars/chess.png",
    role: "player",
    isNpc: false,
    password: "",
    hasPassword: false,
  },
];

const STORAGE_ACCOUNTS_KEY = "oghea_xp_accounts_v1";
const SESSION_CHANNEL_NAME = "oghea_xp_accounts_channel";

function loadSavedAccounts(): UserProfile[] {
  if (import.meta.env.PROD) return [];
  try {
    const raw = localStorage.getItem(STORAGE_ACCOUNTS_KEY);
    if (!raw) return INITIAL_ACCOUNTS;
    const parsed = JSON.parse(raw) as UserProfile[];
    return parsed.length > 0 ? parsed : INITIAL_ACCOUNTS;
  } catch {
    return INITIAL_ACCOUNTS;
  }
}

function saveAndBroadcastAccounts(accounts: UserProfile[]) {
  if (import.meta.env.PROD) return;
  const sanitized: UserProfile[] = accounts.map((acc) => ({
    id: acc.id,
    ownerDiscordId: acc.ownerDiscordId,
    name: acc.name,
    avatar: acc.avatar,
    role: acc.role,
    isNpc: acc.isNpc,
    hasPassword: Boolean(acc.hasPassword || acc.password),
  }));
  try {
    localStorage.setItem(STORAGE_ACCOUNTS_KEY, JSON.stringify(sanitized));
  } catch {
    // Ignora erro de quota
  }
  if (typeof BroadcastChannel !== "undefined") {
    const bc = new BroadcastChannel(SESSION_CHANNEL_NAME);
    bc.postMessage({ type: "SYNC_XP_ACCOUNTS", accounts: sanitized });
    bc.close();
  }
}

interface AuthConfigResponse {
  discordOAuthEnabled: boolean;
  allowDevLogin: boolean;
}

interface SessionState {
  accounts: UserProfile[];
  discordSession: DiscordSession | null;
  currentUser: UserProfile | null;
  actingAs: UserProfile | null;
  isLoggingOff: boolean;
  backendAvailable: boolean;
  discordOAuthEnabled: boolean;
  allowDevLogin: boolean;
  authInitialized: boolean;
  initAuth: () => Promise<void>;
  startDiscordOAuth: () => void;
  signInWithDiscordDev: (discordHandle: string) => Promise<DiscordSession>;
  signOutDiscord: () => Promise<void>;
  login: (user: UserProfile) => void;
  logoff: () => void;
  beginLogoff: (durationMs?: number) => void;
  verifyAccountPassword: (accountId: string, password: string) => Promise<boolean>;
  registerPlayerAccount: (
    name: string,
    password: string,
    avatarSrc: string
  ) => Promise<UserProfile>;
  switchPersona: (targetNpc: UserProfile) => void;
  syncActingAs: (npcs: UserProfile[]) => void;
}

export const useSessionStore = create<SessionState>((set, get) => ({
  accounts: loadSavedAccounts(),
  discordSession: null,
  currentUser: null,
  actingAs: null,
  isLoggingOff: false,
  backendAvailable: false,
  discordOAuthEnabled: false,
  allowDevLogin: false,
  authInitialized: false,

  initAuth: async () => {
    try {
      const config = await apiFetch<AuthConfigResponse>("/api/auth/config");
      let session: DiscordSession | null = null;
      let serverAccounts: UserProfile[] = [];

      try {
        session = await apiFetch<DiscordSession>("/api/auth/me");
        serverAccounts = await apiFetch<UserProfile[]>("/api/xp-accounts");
      } catch {
        session = null;
      }

      set({
        backendAvailable: true,
        discordOAuthEnabled: config.discordOAuthEnabled,
        allowDevLogin: config.allowDevLogin,
        discordSession: session,
        accounts: session ? serverAccounts : [],
        authInitialized: true,
      });
    } catch {
      // Em producao, nunca ativamos fallback offline nem login simulado local
      if (import.meta.env.PROD) {
        set({
          backendAvailable: false,
          discordOAuthEnabled: false,
          allowDevLogin: false,
          discordSession: null,
          accounts: [],
          authInitialized: true,
        });
        return;
      }
      // Fallback automatico apenas em desenvolvimento local quando o backend nao esta rodando
      set({
        backendAvailable: false,
        discordOAuthEnabled: false,
        allowDevLogin: true,
        authInitialized: true,
      });
    }
  },

  startDiscordOAuth: () => {
    try {
      sessionStorage.setItem("oghea_oauth_return", "1");
    } catch {
      // Ignora storage bloqueado
    }
    window.location.href = `${API_BASE_URL}/api/auth/discord/login`;
  },

  signInWithDiscordDev: async (discordHandle: string) => {
    if (get().backendAvailable) {
      const session = await apiFetch<DiscordSession>("/api/auth/dev-login", {
        method: "POST",
        body: JSON.stringify({ discordHandle }),
      });
      const serverAccounts = await apiFetch<UserProfile[]>("/api/xp-accounts");
      set({
        discordSession: session,
        accounts: serverAccounts,
        currentUser: null,
        actingAs: null,
      });
      return session;
    }

    const clean = discordHandle.trim().replace(/^@/, "").toLowerCase();
    const role: UserRole = "player";
    const session: DiscordSession = {
      discordId: `discord-${clean}`,
      discordUsername: clean,
      role,
    };
    set({
      discordSession: session,
      currentUser: null,
      actingAs: null,
    });
    return session;
  },

  signOutDiscord: async () => {
    if (get().backendAvailable) {
      try {
        await apiFetch<{ ok: boolean }>("/api/auth/logout", { method: "POST" });
      } catch {
        // Ignora falha de rede ao deslogar
      }
    }
    if (typeof localStorage !== "undefined") {
      try {
        if (import.meta.env.PROD || get().backendAvailable) {
          localStorage.removeItem(STORAGE_ACCOUNTS_KEY);
          localStorage.removeItem("oghea_aol_messages_v1");
          localStorage.removeItem("oghea_aol_contacts_v1");
        }
      } catch {
        // Ignora erro de storage bloqueado
      }
    }
    set({
      discordSession: null,
      accounts: get().backendAvailable || import.meta.env.PROD ? [] : get().accounts,
      currentUser: null,
      actingAs: null,
    });
  },

  login: (user: UserProfile) =>
    set({
      currentUser: user,
      actingAs: user.role === "master" ? null : user,
      isLoggingOff: false,
    }),

  logoff: () => set({ currentUser: null, actingAs: null, isLoggingOff: false }),

  beginLogoff: (durationMs = 3400) => {
    if (get().isLoggingOff) return;
    set({ isLoggingOff: true });
    window.setTimeout(() => {
      set({ currentUser: null, actingAs: null, isLoggingOff: false });
    }, durationMs);
  },

  verifyAccountPassword: async (accountId, password) => {
    if (get().backendAvailable) {
      const res = await apiFetch<{ ok: boolean }>(
        `/api/xp-accounts/${accountId}/verify`,
        {
          method: "POST",
          body: JSON.stringify({ password }),
        }
      );
      return res.ok;
    }

    const localAcc = get().accounts.find((a) => a.id === accountId);
    if (!localAcc?.password) return true;
    return localAcc.password === password;
  },

  registerPlayerAccount: async (name, password, avatarSrc) => {
    if (get().backendAvailable) {
      const created = await apiFetch<UserProfile>("/api/xp-accounts", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          password: password.trim(),
          avatar: avatarSrc || "/xp/avatars/chess.png",
        }),
      });
      set({ accounts: [...get().accounts, created] });
      return created;
    }

    const ownerDiscordId = get().discordSession?.discordId || "discord-local";
    const newAccount: UserProfile = {
      id: `player-${Date.now()}`,
      ownerDiscordId,
      name: name.trim(),
      avatar: avatarSrc || "/xp/avatars/chess.png",
      role: "player",
      isNpc: false,
      password: password.trim(),
      hasPassword: Boolean(password.trim()),
    };
    const nextAccounts = [...get().accounts, newAccount];
    set({ accounts: nextAccounts });
    saveAndBroadcastAccounts(nextAccounts);
    return newAccount;
  },

  switchPersona: (targetNpc: UserProfile) =>
    set((state) => {
      if (state.currentUser?.role !== "master" || !targetNpc.isNpc) {
        return state;
      }
      return { actingAs: targetNpc };
    }),

  syncActingAs: (npcs: UserProfile[]) =>
    set((state) => {
      if (state.currentUser?.role !== "master") return state;
      const current = state.actingAs;
      const live = current ? npcs.find((npc) => npc.id === current.id) : undefined;
      if (!live) {
        return { actingAs: npcs[0] || null };
      }
      if (current && live.name === current.name && live.avatar === current.avatar) {
        return state;
      }
      return { actingAs: live };
    }),
}));

if (typeof window !== "undefined") {
  if (typeof BroadcastChannel !== "undefined") {
    const channel = new BroadcastChannel(SESSION_CHANNEL_NAME);
    channel.onmessage = (event) => {
      if (!useSessionStore.getState().backendAvailable && event.data?.type === "SYNC_XP_ACCOUNTS") {
        useSessionStore.setState({ accounts: event.data.accounts });
      }
    };
  }

  window.addEventListener("storage", (event) => {
    if (
      !useSessionStore.getState().backendAvailable &&
      event.key === STORAGE_ACCOUNTS_KEY &&
      event.newValue
    ) {
      try {
        useSessionStore.setState({ accounts: JSON.parse(event.newValue) });
      } catch {
        // Ignora erro de JSON
      }
    }
  });
}
