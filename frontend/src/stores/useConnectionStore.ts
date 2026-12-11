import { create } from "zustand";

const CONNECTION_PREFS_KEY = "oghea_connection_prefs_v1";

export type ConnectionStatus = "disconnected" | "dialing" | "connected";

function loadAutoConnect(): boolean {
  try {
    const raw = localStorage.getItem(CONNECTION_PREFS_KEY);
    if (!raw) return true;
    const parsed = JSON.parse(raw) as { autoConnect?: unknown };
    return parsed.autoConnect !== false;
  } catch {
    return true;
  }
}

function persistAutoConnect(autoConnect: boolean) {
  try {
    localStorage.setItem(
      CONNECTION_PREFS_KEY,
      JSON.stringify({ autoConnect })
    );
  } catch {
    // Ignora quota ou storage bloqueado
  }
}

interface ConnectionStoreState {
  status: ConnectionStatus;
  dialerOpen: boolean;
  autoConnect: boolean;
  setAutoConnect: (autoConnect: boolean) => void;
  resetForLogin: () => void;
  openDialer: () => void;
  closeDialer: () => void;
  startDialing: () => void;
  markConnected: () => void;
  cancelDialing: () => void;
  disconnect: () => void;
}

export const useConnectionStore = create<ConnectionStoreState>((set, get) => ({
  status: "disconnected",
  dialerOpen: false,
  autoConnect: loadAutoConnect(),

  setAutoConnect: (autoConnect) => {
    set({ autoConnect });
    persistAutoConnect(autoConnect);
  },

  resetForLogin: () => set({ status: "disconnected", dialerOpen: true }),

  openDialer: () => set({ dialerOpen: true }),

  closeDialer: () => set({ dialerOpen: false }),

  startDialing: () => {
    if (get().status === "connected") return;
    set({ status: "dialing", dialerOpen: true });
  },

  markConnected: () => set({ status: "connected" }),

  cancelDialing: () => set({ status: "disconnected", dialerOpen: false }),

  disconnect: () => set({ status: "disconnected", dialerOpen: true }),
}));
