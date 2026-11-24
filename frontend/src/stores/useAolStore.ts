import { create } from "zustand";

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
  name: string;
  screenName: string;
  category: string;
  status: AolStatus;
  isNpc: boolean;
  avatar: string;
  location: string;
  occupation: string;
  memberSince: string;
  awayMessage: string;
  bio: string;
  warnLevel: number;
  blocked?: boolean;
  profileStyle: AolTextStyle;
  aiEnabled: boolean;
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

interface AolStoreState {
  contacts: AolContact[];
  selectedBuddyId: string;
  messages: AolMessage[];
  typingByContactId: Record<string, boolean>;
  unreadByContactId: Record<string, number>;
  selectBuddy: (buddyId: string) => void;
  sendMessage: (
    fromId: string,
    fromName: string,
    toId: string,
    text: string,
    sentManuallyByMaster?: boolean,
    style?: AolTextStyle
  ) => void;
  updateContactProfile: (
    contactId: string,
    updates: Partial<
      Pick<
        AolContact,
        "awayMessage" | "location" | "occupation" | "bio" | "status" | "profileStyle"
      >
    >
  ) => void;
  toggleContactOnline: (contactId: string) => void;
  toggleContactAi: (contactId: string) => void;
  warnContact: (
    fromId: string,
    fromName: string,
    targetId: string,
    anonymous?: boolean,
    isRetaliation?: boolean
  ) => void;
  resetWarnLevel: (contactId: string) => void;
  decayAllWarnLevels: () => void;
  toggleBlockContact: (targetId: string) => void;
  clearConversation: (userA: string, userB: string) => void;
}

function formatTimeNow(): string {
  const now = new Date();
  return now.toTimeString().slice(0, 8);
}

const STORAGE_MESSAGES_KEY = "zakaria_aol_messages_v6";
const STORAGE_CONTACTS_KEY = "zakaria_aol_contacts_v6";
const CHANNEL_NAME = "zakaria_aol_realtime_channel";

const INITIAL_CONTACTS: AolContact[] = [
  {
    id: "npc-1",
    name: "Detetive Silva",
    screenName: "silva_investigacoes",
    category: "Contatos",
    status: "online",
    isNpc: true,
    avatar: "/xp/icons/676(32x32).png",
    location: "Distrito Central - 4a Delegacia de Zakaria",
    occupation: "Investigador Policial",
    memberSince: "Março de 2001",
    awayMessage: "Na delegacia revisando os arquivos de 2003.",
    bio: "Se tiver informacoes urgentes sobre o caso do Armazem 7, deixe mensagem direta. Nao envie arquivos suspeitos por aqui.",
    warnLevel: 0,
    blocked: false,
    profileStyle: {
      textColor: "#0d234a",
      bgColor: "#eef3fa",
      fontFamily: "Courier New, monospace",
    },
    aiEnabled: true,
    aiReplies: [
      "Nao fale sobre isso em canal aberto. Voce verificou o deposito bancario de ontem?",
      "Interessante... Mas ainda falta o nome de quem assinou o documento na ZakariaNet.",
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
    category: "Contatos",
    status: "offline",
    isNpc: true,
    avatar: "/xp/icons/307(32x32).png",
    location: "Rua das Relojoarias, 114 - Centro Antigo",
    occupation: "Antiquaria e Avaliadora",
    memberSince: "Julho de 2002",
    awayMessage: "Loja fechada. Volto amanha as 09h.",
    bio: "Compra e venda de relogios antigos, moedas raras e documentos historicos de Zakaria. Atendimento somente com hora marcada.",
    warnLevel: 0,
    blocked: false,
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
    name: "teste",
    screenName: "teste_xp2004",
    category: "Jogadores",
    status: "online",
    isNpc: false,
    avatar: "/xp/avatars/chess.png",
    location: "Zakaria",
    occupation: "Morador de Zakaria",
    memberSince: "Janeiro de 2004",
    awayMessage: "~* Ouvindo Linkin Park - In The End no Winamp *~",
    bio: "Bem-vindo ao meu perfil do AIM!! Se nao responder e pq to jogando CS na lan house.",
    warnLevel: 0,
    blocked: false,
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
    text: "Conseguiu acessar o computador? Preciso que voce olhe o seu extrato no Zakaria Bank.",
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
  try {
    const raw = localStorage.getItem(STORAGE_MESSAGES_KEY);
    if (!raw) return INITIAL_MESSAGES;
    return JSON.parse(raw) as AolMessage[];
  } catch {
    return INITIAL_MESSAGES;
  }
}

function loadSavedContacts(): AolContact[] {
  try {
    const raw = localStorage.getItem(STORAGE_CONTACTS_KEY);
    if (!raw) return INITIAL_CONTACTS;
    return JSON.parse(raw) as AolContact[];
  } catch {
    return INITIAL_CONTACTS;
  }
}

function saveAndBroadcastState(messages: AolMessage[], contacts: AolContact[]) {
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

export const useAolStore = create<AolStoreState>((set, get) => ({
  contacts: loadSavedContacts(),
  selectedBuddyId: "npc-1",
  messages: loadSavedMessages(),
  typingByContactId: {},
  unreadByContactId: {},

  selectBuddy: (buddyId) =>
    set((state) => ({
      selectedBuddyId: buddyId,
      unreadByContactId: {
        ...state.unreadByContactId,
        [buddyId]: 0,
      },
    })),

  sendMessage: (fromId, fromName, toId, text, sentManuallyByMaster = false, style) => {
    const trimmed = text.trim();
    if (!trimmed) return;

    // Verifica se o remetente esta com 100% de Warn Level (conta silenciada pelo AIM)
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

  updateContactProfile: (contactId, updates) =>
    set((state) => {
      const nextContacts: AolContact[] = state.contacts.map((c) =>
        c.id === contactId ? { ...c, ...updates } : c
      );
      saveAndBroadcastState(state.messages, nextContacts);
      return { contacts: nextContacts };
    }),

  toggleContactOnline: (contactId) =>
    set((state) => {
      const nextContacts: AolContact[] = state.contacts.map((c) =>
        c.id === contactId
          ? { ...c, status: c.status === "online" ? "offline" : "online" }
          : c
      );
      saveAndBroadcastState(state.messages, nextContacts);
      return { contacts: nextContacts };
    }),

  toggleContactAi: (contactId) =>
    set((state) => ({
      contacts: (() => {
        const nextContacts = state.contacts.map((c) =>
          c.id === contactId ? { ...c, aiEnabled: !c.aiEnabled } : c
        );
        saveAndBroadcastState(state.messages, nextContacts);
        return nextContacts;
      })(),
    })),

  warnContact: (fromId, fromName, targetId, anonymous = false, isRetaliation = false) => {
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

    // Se o jogador deu um Warn (nao-anonimo) em um NPC Online com IA ativa, o NPC revida com uma Warn War!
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

        // Se nao foi anonimo, o NPC devolve o Warn no jogador ("Warn War"!)
        if (!anonymous) {
          get().warnContact(currentNpc.id, currentNpc.name, fromId, false, true);
        }
      }, 1200);
    }
  },

  resetWarnLevel: (contactId) =>
    set((state) => {
      const nextContacts = state.contacts.map((c) =>
        c.id === contactId ? { ...c, warnLevel: 0 } : c
      );
      saveAndBroadcastState(state.messages, nextContacts);
      return { contacts: nextContacts };
    }),

  decayAllWarnLevels: () =>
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
    }),

  toggleBlockContact: (targetId) =>
    set((state) => {
      const nextContacts = state.contacts.map((c) =>
        c.id === targetId ? { ...c, blocked: !c.blocked } : c
      );
      saveAndBroadcastState(state.messages, nextContacts);
      return { contacts: nextContacts };
    }),

  clearConversation: (userA, userB) =>
    set((state) => {
      const nextMessages = state.messages.filter(
        (m) =>
          !(
            (m.fromId === userA && m.toId === userB) ||
            (m.fromId === userB && m.toId === userA)
          )
      );
      saveAndBroadcastState(nextMessages, state.contacts);
      return { messages: nextMessages };
    }),
}));

if (typeof window !== "undefined") {
  if (typeof BroadcastChannel !== "undefined") {
    const channel = new BroadcastChannel(CHANNEL_NAME);
    channel.onmessage = (event) => {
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
}
