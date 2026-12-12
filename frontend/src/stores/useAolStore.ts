import { create } from "zustand";
import { apiFetch, getWsUrl } from "../services/api";
import {
  normalizeScreenName,
  sanitizeMasterScreenName,
  validatePlayerScreenName,
} from "../utils/screenName";
import { useConnectionStore } from "./useConnectionStore";
import { useSessionStore } from "./useSessionStore";

export type AolStatus = "online" | "away" | "offline";

export interface AolTextStyle {
  textColor: string;
  bgColor: string;
  fontFamily: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
}

export interface AolContact {
  id: string;
  ownerUserId?: string;
  name: string;
  screenName: string;
  password?: string;
  category: string;
  status: AolStatus;
  isNpc: boolean;
  isPublic: boolean;
  isStarter: boolean;
  avatar: string;
  location: string;
  occupation: string;
  memberSince: string;
  awayMessage: string;
  bio: string;
  warnLevel: number;
  blocked?: boolean;
  buddyIds: string[];
  profileStyle: AolTextStyle;
  aiEnabled: boolean;
  aiSystemPrompt?: string;
  aiReplies: string[];
  aiWarnReactions: string[];
}

export interface AolMessage {
  id: string;
  fromId: string;
  fromName: string;
  toId: string;
  text: string;
  timestamp: string;
  style?: AolTextStyle;
}

interface RegisterAimPayload {
  ownerUserId: string;
  name: string;
  screenName: string;
  password: string;
  avatar: string;
  location: string;
  occupation: string;
  awayMessage: string;
  bio: string;
  profileStyle: AolTextStyle;
  initialBuddyIds: string[];
}

export interface CreateNpcPayload {
  name: string;
  screenName: string;
  avatar: string;
  category?: string;
  status?: AolStatus;
  isPublic?: boolean;
  isStarter?: boolean;
  location: string;
  occupation: string;
  awayMessage: string;
  bio: string;
  profileStyle: AolTextStyle;
  initialBuddyIds: string[];
  aiEnabled?: boolean;
  aiSystemPrompt?: string;
  aiReplies?: string[];
  aiWarnReactions?: string[];
}

export type UpdateNpcPayload = Partial<
  Pick<
    AolContact,
    | "name"
    | "screenName"
    | "avatar"
    | "category"
    | "status"
    | "isPublic"
    | "isStarter"
    | "location"
    | "occupation"
    | "awayMessage"
    | "bio"
    | "profileStyle"
    | "aiEnabled"
    | "aiSystemPrompt"
    | "aiReplies"
    | "aiWarnReactions"
  >
>;

interface AolStoreState {
  contacts: AolContact[];
  selectedBuddyId: string;
  messages: AolMessage[];
  typingByContactId: Record<string, boolean>;
  unreadByContactId: Record<string, number>;
  signedInContactByXpUser: Record<string, string | null>;
  npcWizardOpen: boolean;
  setNpcWizardOpen: (open: boolean) => void;
  syncFromBackend: () => Promise<void>;
  connectWebSocket: () => void;
  disconnectWebSocket: () => void;
  resetForLogout: () => void;
  selectBuddy: (buddyId: string) => void;
  signInAim: (
    xpUserId: string,
    screenName: string,
    password: string
  ) => Promise<{ ok: boolean; error?: string; contact?: AolContact }>;
  signOutAim: (xpUserId: string) => void;
  signOutAllAim: () => void;
  registerAimAccount: (
    payload: RegisterAimPayload
  ) => Promise<{ ok: boolean; error?: string; contact?: AolContact }>;
  createNpcAccount: (
    payload: CreateNpcPayload
  ) => Promise<{ ok: boolean; error?: string; contact?: AolContact }>;
  updateNpc: (npcId: string, updates: UpdateNpcPayload) => Promise<AolContact>;
  addBuddyByScreenName: (
    ownerContactId: string,
    targetScreenName: string
  ) => Promise<{ ok: boolean; error?: string; addedName?: string }>;
  removeBuddy: (ownerContactId: string, targetContactId: string) => Promise<void>;
  sendMessage: (
    fromId: string,
    fromName: string,
    toId: string,
    text: string,
    sentManuallyByMaster?: boolean,
    style?: AolTextStyle
  ) => Promise<void>;
  updateContactProfile: (
    contactId: string,
    updates: Partial<
      Pick<
        AolContact,
        "avatar" | "awayMessage" | "location" | "occupation" | "bio" | "status" | "profileStyle"
      >
    >
  ) => Promise<void>;
  toggleContactOnline: (contactId: string) => Promise<void>;
  toggleContactAi: (contactId: string) => Promise<void>;
  warnContact: (
    fromId: string,
    fromName: string,
    targetId: string,
    anonymous?: boolean,
    isRetaliation?: boolean
  ) => Promise<void>;
  resetWarnLevel: (contactId: string) => Promise<void>;
  decayAllWarnLevels: () => void;
  toggleBlockContact: (targetId: string) => Promise<void>;
  clearConversation: (userA: string, userB: string) => Promise<void>;
}

function formatTimeNow(): string {
  const now = new Date();
  return now.toTimeString().slice(0, 8);
}

const STORAGE_MESSAGES_KEY = "oghea_aol_messages_v1";
const STORAGE_CONTACTS_KEY = "oghea_aol_contacts_v1";
const CHANNEL_NAME = "oghea_aol_realtime_channel";

const INITIAL_CONTACTS: AolContact[] = [
  {
    id: "npc-1",
    name: "Detetive Silva",
    screenName: "silva_investigacoes",
    password: "",
    category: "Contatos",
    status: "online",
    isNpc: true,
    isPublic: true,
    isStarter: true,
    avatar: "/xp/icons/676(32x32).png",
    location: "Distrito Central - 4a Delegacia de Oghea",
    occupation: "Investigador Policial",
    memberSince: "Março de 2001",
    awayMessage: "Na delegacia revisando os arquivos de 2003.",
    bio: "Se tiver informacoes urgentes sobre o caso do Armazem 7, deixe mensagem direta. Nao envie arquivos suspeitos por aqui.",
    warnLevel: 0,
    blocked: false,
    buddyIds: ["1", "npc-2"],
    profileStyle: {
      textColor: "#0d234a",
      bgColor: "#eef3fa",
      fontFamily: "Courier New, monospace",
    },
    aiEnabled: true,
    aiReplies: [
      "Nao fale sobre isso em canal aberto. Voce verificou o deposito bancario de ontem?",
      "Interessante... Mas ainda falta o nome de quem assinou o documento na OgheaNet.",
      "Me encontre perto do arquivo municipal se descobrir mais alguma coisa.",
      "Vou puxar a ficha desse suspeito aqui no terminal. Me da dois minutos.",
    ],
    aiWarnReactions: [
      "Voce acabou de me dar um Warn no AIM?! Ta achando que terminal da policia e brinquadeira? Toma um Warn de volta!",
      "Continua clicando em Warn pra voce ver se eu nao travo a sua conta em 100%!",
      "Mais um Warn?! Vou cortar seu acesso aos arquivos da investigacao!",
    ],
  },
  {
    id: "npc-2",
    name: "Dona Helena",
    screenName: "helena_antiguidades",
    password: "",
    category: "Contatos",
    status: "offline",
    isNpc: true,
    isPublic: true,
    isStarter: true,
    avatar: "/xp/icons/307(32x32).png",
    location: "Rua das Relojoarias, 114 - Centro Antigo",
    occupation: "Antiquaria e Avaliadora",
    memberSince: "Julho de 2002",
    awayMessage: "Loja fechada. Volto amanha as 09h.",
    bio: "Compra e venda de relogios antigos, moedas raras e documentos historicos de Oghea. Atendimento somente com hora marcada.",
    warnLevel: 0,
    blocked: false,
    buddyIds: ["1", "npc-1"],
    profileStyle: {
      textColor: "#4a154b",
      bgColor: "#fdf4ff",
      fontFamily: "Georgia, serif",
    },
    aiEnabled: true,
    aiReplies: [
      "Querido, aquela caixa antiga que voce perguntou ja foi vendida ontem a noite.",
      "Se precisar falar sobre o relogio antigo, passe na loja.",
    ],
    aiWarnReactions: [
      "Que falta de educacao me dar um Warn! Os jovens de hoje nao tem respeito no AIM!",
      "Pare de apertar esse botao de Warn na minha conta, menino!",
    ],
  },
  {
    id: "1",
    ownerUserId: "1",
    name: "teste",
    screenName: "teste_xp2004",
    password: "",
    category: "Jogadores",
    status: "online",
    isNpc: false,
    isPublic: false,
    isStarter: false,
    avatar: "/xp/avatars/chess.png",
    location: "Oghea",
    occupation: "Morador de Oghea",
    memberSince: "Janeiro de 2004",
    awayMessage: "~* Ouvindo Linkin Park - In The End no Winamp *~",
    bio: "Bem-vindo ao meu perfil do AIM!! Se nao responder e pq to jogando CS na lan house.",
    warnLevel: 0,
    blocked: false,
    buddyIds: ["npc-1", "npc-2"],
    profileStyle: {
      textColor: "#00ff41",
      bgColor: "#0a0a0a",
      fontFamily: "Comic Sans MS, Tahoma, sans-serif",
    },
    aiEnabled: false,
    aiReplies: [],
    aiWarnReactions: [],
  },
];

const INITIAL_MESSAGES: AolMessage[] = [
  {
    id: "msg-1",
    fromId: "npc-1",
    fromName: "Detetive Silva",
    toId: "1",
    text: "Conseguiu acessar o computador? Preciso que voce olhe o seu extrato no Oghea Bank.",
    timestamp: "16:40:12",
    style: {
      textColor: "#0d234a",
      bgColor: "transparent",
      fontFamily: "Courier New, monospace",
    },
  },
  {
    id: "msg-2",
    fromId: "1",
    fromName: "teste",
    toId: "npc-1",
    text: "Acabei de ligar o PC. Vou abrir o aplicativo do banco agora.",
    timestamp: "16:41:05",
    style: {
      textColor: "#003399",
      bgColor: "#ffffcc",
      fontFamily: "Comic Sans MS, Tahoma, sans-serif",
    },
  },
];

function loadSavedMessages(): AolMessage[] {
  if (import.meta.env.PROD) return [];
  try {
    const raw = localStorage.getItem(STORAGE_MESSAGES_KEY);
    if (!raw) return INITIAL_MESSAGES;
    return JSON.parse(raw) as AolMessage[];
  } catch {
    return INITIAL_MESSAGES;
  }
}

function loadSavedContacts(): AolContact[] {
  if (import.meta.env.PROD) return [];
  try {
    const raw = localStorage.getItem(STORAGE_CONTACTS_KEY);
    if (!raw) return INITIAL_CONTACTS;
    return JSON.parse(raw) as AolContact[];
  } catch {
    return INITIAL_CONTACTS;
  }
}

function saveAndBroadcastState(messages: AolMessage[], contacts: AolContact[]) {
  if (import.meta.env.PROD) return;
  try {
    localStorage.setItem(STORAGE_MESSAGES_KEY, JSON.stringify(messages));
    localStorage.setItem(STORAGE_CONTACTS_KEY, JSON.stringify(contacts));
  } catch {
    // Ignora erro de quota
  }
  if (typeof BroadcastChannel !== "undefined") {
    const bc = new BroadcastChannel(CHANNEL_NAME);
    bc.postMessage({ type: "SYNC_AOL_STATE", messages, contacts });
    bc.close();
  }
}

function broadcastTyping(contactId: string, isTyping: boolean) {
  if (typeof BroadcastChannel !== "undefined") {
    const bc = new BroadcastChannel(CHANNEL_NAME);
    bc.postMessage({ type: "SYNC_AOL_TYPING", contactId, isTyping });
    bc.close();
  }
}

function isBackendMode(): boolean {
  return useSessionStore.getState().backendAvailable;
}

/** Keep the Windows XP session (login card / taskbar) in sync after an AIM profile save. */
function syncSessionProfile(saved: AolContact) {
  const state = useSessionStore.getState();
  const current = state.currentUser;
  if (current && (saved.id === current.id || saved.ownerUserId === current.id)) {
    const accountId = saved.ownerUserId || current.id;
    useSessionStore.setState({
      currentUser: { ...current, avatar: saved.avatar },
      accounts: state.accounts.map((acc) =>
        acc.id === accountId ? { ...acc, avatar: saved.avatar } : acc
      ),
    });
  }
  const after = useSessionStore.getState();
  if (after.actingAs?.id === saved.id) {
    useSessionStore.setState({
      actingAs: {
        ...after.actingAs,
        name: saved.name,
        avatar: saved.avatar,
      },
    });
  }
}

let activeWs: WebSocket | null = null;
let reconnectTimer: number | null = null;
let presenceHeartbeatTimer: number | null = null;
let intentionalWsClose = false;

function sendWsPresenceFrame(contactId: string, active: boolean): void {
  if (!activeWs || activeWs.readyState !== WebSocket.OPEN) return;
  try {
    activeWs.send(
      JSON.stringify({
        type: "AIM_PRESENCE",
        contactId,
        active,
      })
    );
  } catch {
    // Socket fechando; o backend limpa no disconnect
  }
}

function getActiveSignedInPlayerContactIds(
  signedMap: Record<string, string | null>
): string[] {
  const session = useSessionStore.getState();
  if (session.currentUser?.role === "master") return [];
  const ids = Object.values(signedMap).filter((v): v is string => Boolean(v));
  return Array.from(new Set(ids));
}

function stopPresenceHeartbeat(): void {
  if (presenceHeartbeatTimer !== null && typeof window !== "undefined") {
    window.clearInterval(presenceHeartbeatTimer);
    presenceHeartbeatTimer = null;
  }
}

function startPresenceHeartbeat(getStore: () => AolStoreState): void {
  stopPresenceHeartbeat();
  if (typeof window === "undefined") return;
  presenceHeartbeatTimer = window.setInterval(() => {
    if (!activeWs || activeWs.readyState !== WebSocket.OPEN) return;
    const activeIds = getActiveSignedInPlayerContactIds(
      getStore().signedInContactByXpUser
    );
    if (activeIds.length === 0) {
      try {
        activeWs.send(JSON.stringify({ type: "PING" }));
      } catch {
        // Ignora falha de envio
      }
      return;
    }
    if (useConnectionStore.getState().status !== "connected") return;
    for (const cid of activeIds) {
      sendWsPresenceFrame(cid, true);
    }
  }, 20_000);
}

export const useAolStore = create<AolStoreState>((set, get) => ({
  contacts: loadSavedContacts(),
  selectedBuddyId: "",
  messages: loadSavedMessages(),
  typingByContactId: {},
  unreadByContactId: {},
  signedInContactByXpUser: {},
  npcWizardOpen: false,

  setNpcWizardOpen: (open) => set({ npcWizardOpen: open }),

  syncFromBackend: async () => {
    if (!isBackendMode()) return;
    try {
      const data = await apiFetch<{
        contacts: AolContact[];
        messages: AolMessage[];
      }>("/api/aim/state");
      set({ contacts: data.contacts, messages: data.messages });
    } catch {
      // Ignora erro temporario de sync
    }
  },

  connectWebSocket: () => {
    if (!isBackendMode() || typeof window === "undefined") return;
    if (
      activeWs &&
      (activeWs.readyState === WebSocket.OPEN ||
        activeWs.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    intentionalWsClose = false;
    const ws = new WebSocket(getWsUrl("/ws/aim"));
    activeWs = ws;

    ws.onopen = () => {
      if (activeWs !== ws) return;
      startPresenceHeartbeat(get);
      if (useConnectionStore.getState().status === "connected") {
        for (const cid of getActiveSignedInPlayerContactIds(
          get().signedInContactByXpUser
        )) {
          sendWsPresenceFrame(cid, true);
        }
      }
    };

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data?.type === "SYNC_AOL_STATE") {
          set({
            messages: data.messages,
            contacts: data.contacts,
          });
        } else if (data?.type === "SYNC_AOL_TYPING") {
          set((state) => ({
            typingByContactId: {
              ...state.typingByContactId,
              [data.contactId]: Boolean(data.isTyping),
            },
          }));
        }
      } catch {
        // Ignora frame malformado
      }
    };

    ws.onclose = () => {
      if (activeWs === ws) {
        activeWs = null;
      }
      stopPresenceHeartbeat();
      if (
        !intentionalWsClose &&
        isBackendMode() &&
        useSessionStore.getState().currentUser
      ) {
        if (reconnectTimer) window.clearTimeout(reconnectTimer);
        reconnectTimer = window.setTimeout(() => {
          useAolStore.getState().connectWebSocket();
        }, 2500);
      }
    };
  },

  disconnectWebSocket: () => {
    intentionalWsClose = true;
    stopPresenceHeartbeat();
    if (reconnectTimer && typeof window !== "undefined") {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (activeWs) {
      const ws = activeWs;
      activeWs = null;
      try {
        ws.close(1000);
      } catch {
        // Ignora socket ja encerrado
      }
    }
  },

  resetForLogout: () => {
    get().signOutAllAim();
    get().disconnectWebSocket();
    set({
      contacts: isBackendMode() || import.meta.env.PROD ? [] : loadSavedContacts(),
      messages: isBackendMode() || import.meta.env.PROD ? [] : loadSavedMessages(),
      selectedBuddyId: "",
      typingByContactId: {},
      unreadByContactId: {},
      signedInContactByXpUser: {},
      npcWizardOpen: false,
    });
  },

  selectBuddy: (buddyId) =>
    set((state) => ({
      selectedBuddyId: buddyId,
      unreadByContactId: {
        ...state.unreadByContactId,
        [buddyId]: 0,
      },
    })),

  signInAim: async (xpUserId, screenName, password) => {
    if (isBackendMode()) {
      const res = await apiFetch<{
        ok: boolean;
        error?: string;
        contact?: AolContact;
      }>("/api/aim/sign-in", {
        method: "POST",
        body: JSON.stringify({ screenName, password }),
      });

      if (res.ok && res.contact) {
        const signedId = res.contact.id;
        set((state) => ({
          signedInContactByXpUser: {
            ...state.signedInContactByXpUser,
            [xpUserId]: signedId,
          },
        }));
        sendWsPresenceFrame(signedId, true);
        await get().syncFromBackend();
      }
      return res;
    }

    const rawName = screenName.trim().toLowerCase();
    const normalized = normalizeScreenName(screenName);
    const found = get().contacts.find(
      (c) =>
        !c.isNpc &&
        (c.screenName.toLowerCase() === normalized ||
          c.screenName.toLowerCase() === rawName ||
          c.name.toLowerCase() === rawName)
    );

    if (!found) {
      return {
        ok: false,
        error:
          "Screen Name nao encontrado. Clique em 'Get a Screen Name' para criar sua conta no AIM.",
      };
    }

    if (found.password && found.password !== password) {
      return { ok: false, error: "Senha incorreta para este Screen Name." };
    }

    const nextContacts: AolContact[] = get().contacts.map((c) =>
      c.id === found.id ? { ...c, status: "online" } : c
    );

    set((state) => ({
      contacts: nextContacts,
      signedInContactByXpUser: {
        ...state.signedInContactByXpUser,
        [xpUserId]: found.id,
      },
    }));
    saveAndBroadcastState(get().messages, nextContacts);

    return { ok: true, contact: found };
  },

  signOutAim: (xpUserId) => {
    const contactId = get().signedInContactByXpUser[xpUserId];
    const nextContacts: AolContact[] = contactId
      ? get().contacts.map((c) =>
          c.id === contactId && !c.isNpc ? { ...c, status: "offline" } : c
        )
      : get().contacts;

    set((state) => ({
      contacts: nextContacts,
      signedInContactByXpUser: {
        ...state.signedInContactByXpUser,
        [xpUserId]: null,
      },
    }));

    if (contactId) {
      if (isBackendMode()) {
        sendWsPresenceFrame(contactId, false);
        void apiFetch<{ ok: boolean }>("/api/aim/sign-out", {
          method: "POST",
          body: JSON.stringify({ contactId }),
          keepalive: true,
        }).catch(() => undefined);
      } else {
        saveAndBroadcastState(get().messages, nextContacts);
      }
    }
  },

  signOutAllAim: () => {
    const activeIds = getActiveSignedInPlayerContactIds(
      get().signedInContactByXpUser
    );
    if (activeIds.length === 0 && Object.keys(get().signedInContactByXpUser).length === 0) {
      return;
    }

    const activeSet = new Set(activeIds);
    const nextContacts: AolContact[] = get().contacts.map((c) =>
      activeSet.has(c.id) && !c.isNpc ? { ...c, status: "offline" } : c
    );

    set({
      contacts: nextContacts,
      signedInContactByXpUser: {},
    });

    if (isBackendMode()) {
      for (const cid of activeIds) {
        sendWsPresenceFrame(cid, false);
      }
      if (activeIds.length > 0 && useSessionStore.getState().discordSession) {
        void apiFetch<{ ok: boolean }>("/api/aim/sign-out", {
          method: "POST",
          body: JSON.stringify({ contactId: null }),
          keepalive: true,
        }).catch(() => undefined);
      }
    } else if (activeIds.length > 0) {
      saveAndBroadcastState(get().messages, nextContacts);
    }
  },

  registerAimAccount: async (payload) => {
    if (isBackendMode()) {
      const res = await apiFetch<{
        ok: boolean;
        error?: string;
        contact?: AolContact;
      }>("/api/aim/register", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      if (res.ok && res.contact) {
        const signedId = res.contact.id;
        set((state) => ({
          signedInContactByXpUser: {
            ...state.signedInContactByXpUser,
            [payload.ownerUserId]: signedId,
          },
          selectedBuddyId: res.contact!.buddyIds[0] || "",
        }));
        sendWsPresenceFrame(signedId, true);
        await get().syncFromBackend();
      }
      return res;
    }

    const validation = validatePlayerScreenName(payload.screenName);
    if (validation.error) {
      return { ok: false, error: validation.error };
    }
    const cleanScreenName = validation.normalized;

    const exists = get().contacts.some(
      (c) => c.screenName.toLowerCase() === cleanScreenName.toLowerCase()
    );
    if (exists) {
      return {
        ok: false,
        error: `O Screen Name "${cleanScreenName}" ja esta em uso. Escolha outro.`,
      };
    }

    const newContact: AolContact = {
      id: payload.ownerUserId,
      ownerUserId: payload.ownerUserId,
      name: payload.name.trim() || cleanScreenName,
      screenName: cleanScreenName,
      password: payload.password.trim(),
      category: "Jogadores",
      status: "online",
      isNpc: false,
      isPublic: false,
      isStarter: false,
      avatar: payload.avatar || "/xp/avatars/chess.png",
      location: payload.location.trim() || "Oghea",
      occupation: payload.occupation.trim() || "Novo Usuario AIM",
      memberSince: "Novembro de 2004",
      awayMessage: payload.awayMessage.trim() || "Acabei de criar meu AIM!",
      bio: payload.bio.trim() || "Ola! Me adicione na sua Buddy List.",
      warnLevel: 0,
      blocked: false,
      buddyIds:
        payload.initialBuddyIds.length > 0
          ? payload.initialBuddyIds
          : get()
              .contacts.filter((c) => c.isNpc && c.isStarter)
              .map((c) => c.id),
      profileStyle: payload.profileStyle,
      aiEnabled: false,
      aiReplies: [],
      aiWarnReactions: [],
    };

    const nextContacts = [
      ...get().contacts.map((c) =>
        c.isNpc && !c.buddyIds.includes(newContact.id)
          ? { ...c, buddyIds: [...c.buddyIds, newContact.id] }
          : c
      ),
      newContact,
    ];

    set((state) => ({
      contacts: nextContacts,
      signedInContactByXpUser: {
        ...state.signedInContactByXpUser,
        [payload.ownerUserId]: newContact.id,
      },
      selectedBuddyId: newContact.buddyIds[0] || "",
    }));

    saveAndBroadcastState(get().messages, nextContacts);
    return { ok: true, contact: newContact };
  },

  createNpcAccount: async (payload) => {
    if (isBackendMode()) {
      const res = await apiFetch<{
        ok: boolean;
        error?: string;
        contact?: AolContact;
      }>("/api/aim/npcs", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      if (res.ok && res.contact) {
        const created = res.contact;
        set((state) => ({
          contacts: [
            ...state.contacts.filter((c) => c.id !== created.id),
            created,
          ],
          npcWizardOpen: false,
        }));
        useSessionStore.getState().switchPersona({
          id: created.id,
          ownerDiscordId:
            useSessionStore.getState().discordSession?.discordId || "master",
          name: created.name,
          avatar: created.avatar,
          role: "player",
          isNpc: true,
        });
      }
      return res;
    }

    const cleanScreenName = sanitizeMasterScreenName(payload.screenName);
    if (cleanScreenName.length < 3) {
      return {
        ok: false,
        error: "Escolha um Screen Name com pelo menos 3 caracteres.",
      };
    }
    const exists = get().contacts.some(
      (c) => c.screenName.toLowerCase() === cleanScreenName.toLowerCase()
    );
    if (exists) {
      return {
        ok: false,
        error: `O Screen Name "${cleanScreenName}" ja esta em uso. Escolha outro.`,
      };
    }

    const npcId = `npc-${Date.now()}`;
    const newNpc: AolContact = {
      id: npcId,
      name: payload.name.trim() || cleanScreenName,
      screenName: cleanScreenName,
      password: "",
      category: payload.category || "Contatos",
      status: payload.status || "online",
      isNpc: true,
      isPublic: payload.isPublic ?? false,
      isStarter: payload.isStarter ?? false,
      avatar: payload.avatar || "/xp/icons/676(32x32).png",
      location: payload.location.trim() || "Oghea",
      occupation: payload.occupation.trim() || "Morador de Oghea",
      memberSince: "Dezembro de 2004",
      awayMessage: payload.awayMessage.trim(),
      bio: payload.bio.trim(),
      warnLevel: 0,
      blocked: false,
      buddyIds: payload.initialBuddyIds,
      profileStyle: payload.profileStyle,
      aiEnabled: payload.aiEnabled ?? true,
      aiSystemPrompt: payload.aiSystemPrompt || "",
      aiReplies: payload.aiReplies?.length
        ? payload.aiReplies
        : ["Acabei de entrar no AIM. Ja te respondo."],
      aiWarnReactions: payload.aiWarnReactions?.length
        ? payload.aiWarnReactions
        : ["Por que me deu um Warn?! Toma um de volta!"],
    };

    const nextContacts = [
      ...get().contacts.map((c) =>
        payload.initialBuddyIds.includes(c.id) && !c.buddyIds.includes(npcId)
          ? { ...c, buddyIds: [...c.buddyIds, npcId] }
          : c
      ),
      newNpc,
    ];
    set({ contacts: nextContacts, npcWizardOpen: false });
    saveAndBroadcastState(get().messages, nextContacts);
    useSessionStore.getState().switchPersona({
      id: newNpc.id,
      ownerDiscordId: "master",
      name: newNpc.name,
      avatar: newNpc.avatar,
      role: "player",
      isNpc: true,
    });
    return { ok: true, contact: newNpc };
  },

  updateNpc: async (npcId, updates) => {
    const prevContacts = get().contacts;
    const optimisticContacts = prevContacts.map((c) =>
      c.id === npcId ? { ...c, ...updates } : c
    );
    set({ contacts: optimisticContacts });

    const sessionState = useSessionStore.getState();
    const updatedTarget = optimisticContacts.find((c) => c.id === npcId);
    if (updatedTarget && sessionState.actingAs?.id === npcId) {
      sessionState.switchPersona({
        ...sessionState.actingAs,
        name: updatedTarget.name,
        avatar: updatedTarget.avatar,
      });
    }

    if (isBackendMode()) {
      try {
        const saved = await apiFetch<AolContact>(`/api/aim/npcs/${npcId}`, {
          method: "PATCH",
          body: JSON.stringify(updates),
        });
        set((state) => ({
          contacts: state.contacts.map((c) => (c.id === npcId ? saved : c)),
        }));
        const curSession = useSessionStore.getState();
        if (curSession.actingAs?.id === npcId) {
          curSession.switchPersona({
            ...curSession.actingAs,
            name: saved.name,
            avatar: saved.avatar,
          });
        }
        return saved;
      } catch (err) {
        set({ contacts: prevContacts });
        throw err;
      }
    }

    saveAndBroadcastState(get().messages, optimisticContacts);
    if (!updatedTarget) {
      throw new Error("NPC nao encontrado.");
    }
    return updatedTarget;
  },

  addBuddyByScreenName: async (ownerContactId, targetScreenName) => {
    if (isBackendMode()) {
      const res = await apiFetch<{
        ok: boolean;
        error?: string;
        addedName?: string;
      }>("/api/aim/buddies/add", {
        method: "POST",
        body: JSON.stringify({ ownerContactId, targetScreenName }),
      });
      if (res.ok) await get().syncFromBackend();
      return res;
    }

    const clean = targetScreenName.trim().toLowerCase();
    if (!clean) {
      return { ok: false, error: "Digite um Screen Name valido." };
    }

    const target = get().contacts.find(
      (c) =>
        c.screenName.toLowerCase() === clean ||
        c.name.toLowerCase() === clean
    );
    if (!target) {
      return {
        ok: false,
        error: `Nenhum usuario encontrado com o Screen Name "${targetScreenName}".`,
      };
    }
    if (target.id === ownerContactId) {
      return { ok: false, error: "Voce nao pode adicionar a si mesmo." };
    }

    const owner = get().contacts.find((c) => c.id === ownerContactId);
    if (owner?.buddyIds.includes(target.id)) {
      return { ok: false, error: `${target.name} ja esta na sua Buddy List.` };
    }

    const nextContacts = get().contacts.map((c) =>
      c.id === ownerContactId
        ? { ...c, buddyIds: [...(c.buddyIds || []), target.id] }
        : c
    );

    set({ contacts: nextContacts });
    saveAndBroadcastState(get().messages, nextContacts);
    return { ok: true, addedName: `${target.name} (${target.screenName})` };
  },

  removeBuddy: async (ownerContactId, targetContactId) => {
    if (isBackendMode()) {
      await apiFetch<{ ok: boolean }>("/api/aim/buddies/remove", {
        method: "POST",
        body: JSON.stringify({ ownerContactId, targetContactId }),
      });
      await get().syncFromBackend();
      return;
    }

    set((state) => {
      const nextContacts = state.contacts.map((c) =>
        c.id === ownerContactId
          ? {
              ...c,
              buddyIds: (c.buddyIds || []).filter((id) => id !== targetContactId),
            }
          : c
      );
      saveAndBroadcastState(state.messages, nextContacts);
      return { contacts: nextContacts };
    });
  },

  sendMessage: async (
    fromId,
    fromName,
    toId,
    text,
    sentManuallyByMaster = false,
    style
  ) => {
    const trimmed = text.trim();
    if (!trimmed) return;

    if (isBackendMode()) {
      const tempId = `optimistic-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const optimisticMsg: AolMessage = {
        id: tempId,
        fromId,
        fromName,
        toId,
        text: trimmed,
        timestamp: formatTimeNow(),
        style,
      };
      set((state) => ({ messages: [...state.messages, optimisticMsg] }));
      try {
        const savedMsg = await apiFetch<AolMessage>("/api/aim/messages", {
          method: "POST",
          body: JSON.stringify({
            fromId,
            fromName,
            toId,
            text: trimmed,
            sentManuallyByMaster,
            style: style || null,
          }),
        });
        set((state) => {
          const alreadySynced = state.messages.some((m) => m.id === savedMsg.id);
          const nextMsgs = alreadySynced
            ? state.messages.filter((m) => m.id !== tempId)
            : state.messages.map((m) => (m.id === tempId ? savedMsg : m));
          return { messages: nextMsgs };
        });
      } catch (err) {
        set((state) => ({
          messages: state.messages.filter((m) => m.id !== tempId),
        }));
        throw err;
      }
      return;
    }

    const senderContact = get().contacts.find((c) => c.id === fromId);
    if (senderContact && (senderContact.warnLevel || 0) >= 100) {
      return;
    }

    const newMsg: AolMessage = {
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      fromId,
      fromName,
      toId,
      text: trimmed,
      timestamp: formatTimeNow(),
      style,
    };

    const nextMessages = [...get().messages, newMsg];
    set({ messages: nextMessages });
    saveAndBroadcastState(nextMessages, get().contacts);

    if (sentManuallyByMaster) return;

    const targetContact = get().contacts.find((c) => c.id === toId);
    if (
      targetContact &&
      targetContact.isNpc &&
      targetContact.aiEnabled &&
      targetContact.status !== "offline" &&
      (targetContact.warnLevel || 0) < 100 &&
      targetContact.aiReplies.length > 0 &&
      fromId !== toId
    ) {
      set((state) => ({
        typingByContactId: { ...state.typingByContactId, [toId]: true },
      }));
      broadcastTyping(toId, true);

      setTimeout(() => {
        const currentTarget = get().contacts.find((c) => c.id === toId);
        if (!currentTarget || !currentTarget.aiEnabled || (currentTarget.warnLevel || 0) >= 100) {
          set((state) => ({
            typingByContactId: { ...state.typingByContactId, [toId]: false },
          }));
          broadcastTyping(toId, false);
          return;
        }

        const existingCount = get().messages.filter(
          (m) => m.fromId === toId && m.toId === fromId
        ).length;
        const replyText =
          currentTarget.aiReplies[existingCount % currentTarget.aiReplies.length];

        const replyMsg: AolMessage = {
          id: `msg-${Date.now()}-ai`,
          fromId: currentTarget.id,
          fromName: currentTarget.name,
          toId: fromId,
          text: replyText,
          timestamp: formatTimeNow(),
          style: {
            textColor: currentTarget.profileStyle?.textColor || "#111111",
            bgColor: "transparent",
            fontFamily: currentTarget.profileStyle?.fontFamily || "Tahoma, sans-serif",
          },
        };

        const updatedMessages = [...get().messages, replyMsg];

        set((state) => {
          const isCurrentlyViewing = state.selectedBuddyId === toId;
          return {
            messages: updatedMessages,
            typingByContactId: { ...state.typingByContactId, [toId]: false },
            unreadByContactId: {
              ...state.unreadByContactId,
              [toId]: isCurrentlyViewing
                ? 0
                : (state.unreadByContactId[toId] || 0) + 1,
            },
          };
        });

        broadcastTyping(toId, false);
        saveAndBroadcastState(updatedMessages, get().contacts);
      }, 1500);
    }
  },

  updateContactProfile: async (contactId, updates) => {
    const prevContacts = get().contacts;
    const nextContacts: AolContact[] = prevContacts.map((c) =>
      c.id === contactId ? { ...c, ...updates } : c
    );
    set({ contacts: nextContacts });
    const optimistic = nextContacts.find((c) => c.id === contactId);
    if (optimistic) syncSessionProfile(optimistic);

    if (isBackendMode()) {
      try {
        const saved = await apiFetch<AolContact>(`/api/aim/profile/${contactId}`, {
          method: "PATCH",
          body: JSON.stringify(updates),
        });
        set((state) => ({
          contacts: state.contacts.map((c) => (c.id === contactId ? saved : c)),
        }));
        syncSessionProfile(saved);
      } catch (err) {
        set({ contacts: prevContacts });
        throw err;
      }
      return;
    }

    saveAndBroadcastState(get().messages, nextContacts);
  },

  toggleContactOnline: async (contactId) => {
    const prevContacts = get().contacts;
    const nextContacts: AolContact[] = prevContacts.map((c) =>
      c.id === contactId
        ? { ...c, status: c.status === "online" ? "offline" : "online" }
        : c
    );
    set({ contacts: nextContacts });

    if (isBackendMode()) {
      try {
        await apiFetch<{ ok: boolean }>(
          `/api/aim/contacts/${contactId}/toggle-online`,
          { method: "POST" }
        );
      } catch (err) {
        set({ contacts: prevContacts });
        throw err;
      }
      return;
    }

    saveAndBroadcastState(get().messages, nextContacts);
  },

  toggleContactAi: async (contactId) => {
    const prevContacts = get().contacts;
    const nextContacts = prevContacts.map((c) =>
      c.id === contactId ? { ...c, aiEnabled: !c.aiEnabled } : c
    );
    set({ contacts: nextContacts });

    if (isBackendMode()) {
      try {
        await apiFetch<{ ok: boolean }>(
          `/api/aim/contacts/${contactId}/toggle-ai`,
          { method: "POST" }
        );
      } catch (err) {
        set({ contacts: prevContacts });
        throw err;
      }
      return;
    }

    saveAndBroadcastState(get().messages, nextContacts);
  },

  warnContact: async (
    fromId,
    fromName,
    targetId,
    anonymous = false,
    isRetaliation = false
  ) => {
    if (isBackendMode()) {
      await apiFetch<{ ok: boolean }>("/api/aim/warn", {
        method: "POST",
        body: JSON.stringify({ fromId, fromName, targetId, anonymous }),
      });
      await get().syncFromBackend();
      return;
    }

    const increment = anonymous ? 5 : 20;
    let nextLevel = 0;
    let targetName = "";

    const nextContacts = get().contacts.map((c) => {
      if (c.id === targetId) {
        nextLevel = Math.min(100, (c.warnLevel || 0) + increment);
        targetName = c.name;
        return { ...c, warnLevel: nextLevel };
      }
      return c;
    });

    const warnerLabel = anonymous ? "An anonymous user" : fromName;
    const penaltyNote =
      nextLevel >= 100
        ? " [ACCOUNT SILENCED AT 100%]"
        : nextLevel >= 30
        ? ` [Rate Limit Active: ${Math.ceil(nextLevel / 15)}s delay]`
        : "";

    const warnSysMsg: AolMessage = {
      id: `msg-${Date.now()}-warn-${Math.random().toString(36).slice(2, 5)}`,
      fromId,
      fromName: "AIM System",
      toId: targetId,
      text: `${warnerLabel} warned ${targetName} (+${increment}%)! Warning Level is now ${nextLevel}%.${penaltyNote}`,
      timestamp: formatTimeNow(),
      style: {
        textColor: "#cc0000",
        bgColor: "#fff0f0",
        fontFamily: "Tahoma, sans-serif",
        bold: true,
      },
    };

    const nextMessages = [...get().messages, warnSysMsg];
    set({ contacts: nextContacts, messages: nextMessages });
    saveAndBroadcastState(nextMessages, nextContacts);

    const targetNpc = nextContacts.find((c) => c.id === targetId);
    if (
      !isRetaliation &&
      targetNpc &&
      targetNpc.isNpc &&
      targetNpc.aiEnabled &&
      targetNpc.status !== "offline" &&
      (targetNpc.warnLevel || 0) < 100
    ) {
      setTimeout(() => {
        const currentNpc = get().contacts.find((c) => c.id === targetId);
        if (!currentNpc || !currentNpc.aiEnabled) return;

        const reactions = currentNpc.aiWarnReactions || [
          "Ta me dando Warn por que?! Toma um Warn de volta!",
        ];
        const reactionText =
          reactions[Math.floor((currentNpc.warnLevel || 20) / 20 - 1) % reactions.length] ||
          reactions[0];

        const angryMsg: AolMessage = {
          id: `msg-${Date.now()}-angry`,
          fromId: currentNpc.id,
          fromName: currentNpc.name,
          toId: fromId,
          text: reactionText,
          timestamp: formatTimeNow(),
          style: {
            textColor: "#990000",
            bgColor: "transparent",
            fontFamily: currentNpc.profileStyle?.fontFamily || "Tahoma, sans-serif",
            bold: true,
          },
        };

        const msgsWithAngry = [...get().messages, angryMsg];
        set({ messages: msgsWithAngry });
        saveAndBroadcastState(msgsWithAngry, get().contacts);

        if (!anonymous) {
          void get().warnContact(currentNpc.id, currentNpc.name, fromId, false, true);
        }
      }, 1200);
    }
  },

  resetWarnLevel: async (contactId) => {
    const prevContacts = get().contacts;
    const nextContacts = prevContacts.map((c) =>
      c.id === contactId ? { ...c, warnLevel: 0 } : c
    );
    set({ contacts: nextContacts });

    if (isBackendMode()) {
      try {
        await apiFetch<{ ok: boolean }>(
          `/api/aim/contacts/${contactId}/reset-warn`,
          { method: "POST" }
        );
      } catch (err) {
        set({ contacts: prevContacts });
        throw err;
      }
      return;
    }

    saveAndBroadcastState(get().messages, nextContacts);
  },

  decayAllWarnLevels: () => {
    if (isBackendMode()) return;
    set((state) => {
      const hasAnyWarn = state.contacts.some((c) => (c.warnLevel || 0) > 0);
      if (!hasAnyWarn) return state;

      const nextContacts = state.contacts.map((c) =>
        (c.warnLevel || 0) > 0
          ? { ...c, warnLevel: Math.max(0, (c.warnLevel || 0) - 5) }
          : c
      );
      saveAndBroadcastState(state.messages, nextContacts);
      return { contacts: nextContacts };
    });
  },

  toggleBlockContact: async (targetId) => {
    const prevContacts = get().contacts;
    const nextContacts = prevContacts.map((c) =>
      c.id === targetId ? { ...c, blocked: !c.blocked } : c
    );
    set({ contacts: nextContacts });

    if (isBackendMode()) {
      try {
        await apiFetch<{ ok: boolean }>(
          `/api/aim/contacts/${targetId}/toggle-block`,
          { method: "POST" }
        );
      } catch (err) {
        set({ contacts: prevContacts });
        throw err;
      }
      return;
    }

    saveAndBroadcastState(get().messages, nextContacts);
  },

  clearConversation: async (userA, userB) => {
    const prevMessages = get().messages;
    const nextMessages = prevMessages.filter(
      (m) =>
        !(
          (m.fromId === userA && m.toId === userB) ||
          (m.fromId === userB && m.toId === userA)
        )
    );
    set({ messages: nextMessages });

    if (isBackendMode()) {
      try {
        await apiFetch<{ ok: boolean }>(
          `/api/aim/messages?userA=${encodeURIComponent(userA)}&userB=${encodeURIComponent(userB)}`,
          { method: "DELETE" }
        );
      } catch (err) {
        set({ messages: prevMessages });
        throw err;
      }
      return;
    }

    saveAndBroadcastState(nextMessages, get().contacts);
  },
}));

if (typeof window !== "undefined") {
  if (typeof BroadcastChannel !== "undefined") {
    const channel = new BroadcastChannel(CHANNEL_NAME);
    channel.onmessage = (event) => {
      if (isBackendMode()) return;
      const data = event.data;
      if (data?.type === "SYNC_AOL_STATE") {
        useAolStore.setState({
          messages: data.messages,
          contacts: data.contacts,
        });
      } else if (data?.type === "SYNC_AOL_TYPING") {
        useAolStore.setState((state) => ({
          typingByContactId: {
            ...state.typingByContactId,
            [data.contactId]: data.isTyping,
          },
        }));
      }
    };
  }

  window.addEventListener("storage", (event) => {
    if (isBackendMode()) return;
    if (event.key === STORAGE_MESSAGES_KEY && event.newValue) {
      try {
        useAolStore.setState({ messages: JSON.parse(event.newValue) });
      } catch {
        // Ignora JSON invalido
      }
    } else if (event.key === STORAGE_CONTACTS_KEY && event.newValue) {
      try {
        useAolStore.setState({ contacts: JSON.parse(event.newValue) });
      } catch {
        // Ignora JSON invalido
      }
    }
  });

  window.addEventListener("pagehide", () => {
    if (!isBackendMode()) return;
    const activeIds = getActiveSignedInPlayerContactIds(
      useAolStore.getState().signedInContactByXpUser
    );
    for (const cid of activeIds) {
      sendWsPresenceFrame(cid, false);
    }
  });

  let prevDiscordId = useSessionStore.getState().discordSession?.discordId ?? null;
  let prevXpUserId = useSessionStore.getState().currentUser?.id ?? null;
  useSessionStore.subscribe((state) => {
    const nextDiscordId = state.discordSession?.discordId ?? null;
    const nextXpUserId = state.currentUser?.id ?? null;

    if (prevDiscordId && !nextDiscordId) {
      useAolStore.getState().resetForLogout();
    } else if (prevXpUserId && !nextXpUserId) {
      useAolStore.getState().signOutAllAim();
      useAolStore.getState().disconnectWebSocket();
    }

    prevDiscordId = nextDiscordId;
    prevXpUserId = nextXpUserId;
  });

  let prevConnStatus = useConnectionStore.getState().status;
  useConnectionStore.subscribe((state) => {
    if (prevConnStatus !== "disconnected" && state.status === "disconnected") {
      useAolStore.getState().signOutAllAim();
    }
    prevConnStatus = state.status;
  });
}
