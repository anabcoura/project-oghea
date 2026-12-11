import { create } from "zustand";
import { type XpIconName } from "../components/desktop/XpIcons";
import { useConnectionStore } from "./useConnectionStore";

export type AppWindowId = "social" | "bank" | "aol" | "master";

const INTERNET_APP_IDS: AppWindowId[] = ["social", "bank", "aol"];

export interface WindowState {
  id: AppWindowId;
  title: string;
  icon: XpIconName;
  isOpen: boolean;
  isMinimized: boolean;
  isMaximized: boolean;
  zIndex: number;
  position: { x: number; y: number };
  size: { width: number; height: number };
  onlyMaster?: boolean;
}

interface WindowStoreState {
  windows: Record<AppWindowId, WindowState>;
  activeWindowId: AppWindowId | null;
  topZIndex: number;
  openWindow: (id: AppWindowId) => void;
  closeWindow: (id: AppWindowId) => void;
  minimizeWindow: (id: AppWindowId) => void;
  toggleMaximizeWindow: (id: AppWindowId) => void;
  focusWindow: (id: AppWindowId) => void;
  moveWindow: (id: AppWindowId, position: { x: number; y: number }) => void;
  setWindowGeometry: (
    id: AppWindowId,
    geometry: { x: number; y: number; width: number; height: number }
  ) => void;
  resetWindows: () => void;
}

const INITIAL_WINDOWS: Record<AppWindowId, WindowState> = {
  social: {
    id: "social",
    title: "OgheaNet - Rede Social & Ficha - Microsoft Internet Explorer",
    icon: "ie6",
    isOpen: false,
    isMinimized: false,
    isMaximized: false,
    zIndex: 10,
    position: { x: 80, y: 40 },
    size: { width: 720, height: 500 },
  },
  bank: {
    id: "bank",
    title: "Oghea Bank - Internet Banking 2004",
    icon: "bank",
    isOpen: false,
    isMinimized: false,
    isMaximized: false,
    zIndex: 11,
    position: { x: 160, y: 80 },
    size: { width: 600, height: 440 },
  },
  aol: {
    id: "aol",
    title: "AIM - AOL Instant Messenger",
    icon: "aol",
    isOpen: false,
    isMinimized: false,
    isMaximized: false,
    zIndex: 12,
    position: { x: 240, y: 50 },
    size: { width: 640, height: 470 },
  },
  master: {
    id: "master",
    title: "Gerenciamento do Computador - Painel do Mestre",
    icon: "master",
    isOpen: false,
    isMinimized: false,
    isMaximized: false,
    zIndex: 13,
    position: { x: 120, y: 60 },
    size: { width: 760, height: 520 },
    onlyMaster: true,
  },
};

export const useWindowStore = create<WindowStoreState>((set) => ({
  windows: INITIAL_WINDOWS,
  activeWindowId: null,
  topZIndex: 20,

  openWindow: (id) => {
    if (
      INTERNET_APP_IDS.includes(id) &&
      useConnectionStore.getState().status !== "connected"
    ) {
      useConnectionStore.getState().openDialer();
      return;
    }
    set((state) => {
      const nextZ = state.topZIndex + 1;
      return {
        topZIndex: nextZ,
        activeWindowId: id,
        windows: {
          ...state.windows,
          [id]: {
            ...state.windows[id],
            isOpen: true,
            isMinimized: false,
            zIndex: nextZ,
          },
        },
      };
    });
  },

  closeWindow: (id) =>
    set((state) => ({
      activeWindowId: state.activeWindowId === id ? null : state.activeWindowId,
      windows: {
        ...state.windows,
        [id]: {
          ...state.windows[id],
          isOpen: false,
          isMinimized: false,
          isMaximized: false,
        },
      },
    })),

  minimizeWindow: (id) =>
    set((state) => ({
      activeWindowId: state.activeWindowId === id ? null : state.activeWindowId,
      windows: {
        ...state.windows,
        [id]: {
          ...state.windows[id],
          isMinimized: true,
        },
      },
    })),

  toggleMaximizeWindow: (id) =>
    set((state) => {
      const nextZ = state.topZIndex + 1;
      return {
        topZIndex: nextZ,
        activeWindowId: id,
        windows: {
          ...state.windows,
          [id]: {
            ...state.windows[id],
            isMaximized: !state.windows[id].isMaximized,
            zIndex: nextZ,
          },
        },
      };
    }),

  focusWindow: (id) =>
    set((state) => {
      const nextZ = state.topZIndex + 1;
      return {
        topZIndex: nextZ,
        activeWindowId: id,
        windows: {
          ...state.windows,
          [id]: {
            ...state.windows[id],
            isMinimized: false,
            zIndex: nextZ,
          },
        },
      };
    }),

  moveWindow: (id, position) =>
    set((state) => ({
      windows: {
        ...state.windows,
        [id]: {
          ...state.windows[id],
          position,
        },
      },
    })),

  setWindowGeometry: (id, { x, y, width, height }) =>
    set((state) => ({
      windows: {
        ...state.windows,
        [id]: {
          ...state.windows[id],
          position: { x, y },
          size: { width, height },
        },
      },
    })),

  resetWindows: () =>
    set({
      windows: INITIAL_WINDOWS,
      activeWindowId: null,
      topZIndex: 20,
    }),
}));
