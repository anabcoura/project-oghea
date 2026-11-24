import { create } from "zustand";

export type UserRole = "player" | "master";

export interface UserProfile {
  id: string;
  name: string;
  avatar: string;
  role: UserRole;
  isNpc: boolean;
}

export const MASTER_NPCS: UserProfile[] = [
  {
    id: "npc-1",
    name: "Detetive Silva",
    avatar: "avatar-detective",
    role: "player",
    isNpc: true,
  },
  {
    id: "npc-2",
    name: "Dona Helena",
    avatar: "avatar-npc",
    role: "player",
    isNpc: true,
  },
];

interface SessionState {
  currentUser: UserProfile | null;
  actingAs: UserProfile | null;
  login: (user: UserProfile) => void;
  logoff: () => void;
  switchPersona: (targetNpc: UserProfile) => void;
}

export const useSessionStore = create<SessionState>((set) => ({
  currentUser: null,
  actingAs: null,

  login: (user: UserProfile) =>
    set({
      currentUser: user,
      // Se for Mestre, ele assume por padrao o primeiro NPC (nunca um jogador)
      actingAs: user.role === "master" ? MASTER_NPCS[0] : user,
    }),

  logoff: () => set({ currentUser: null, actingAs: null }),

  switchPersona: (targetNpc: UserProfile) =>
    set((state) => {
      // Bloqueia qualquer tentativa de assumir um perfil que nao seja NPC
      if (state.currentUser?.role !== "master" || !targetNpc.isNpc) {
        return state;
      }
      return { actingAs: targetNpc };
    }),
}));
