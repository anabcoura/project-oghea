import { create } from "zustand";
import { type XpIconName } from "../components/desktop/XpIcons";
import { useConnectionStore } from "./useConnectionStore";

export type AppWindowId = "social" | "bank" | "aol" | "master";
export type WindowAnimation = "minimize" | "restore" | null;

const INTERNET_APP_IDS: AppWindowId[] = ["social", "bank", "aol"];
const MINIMIZE_ANIMATION_MS = 190;
const RESTORE_ANIMATION_MS = 190;
const animationTimers = new Map<AppWindowId, number>();

export interface WindowState {
  id: AppWindowId;
  title: string;
  icon: XpIconName;
  isOpen: boolean;
  isMinimized: boolean;
  isMaximized: boolean;
  animation: WindowAnimation;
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
    animation: null,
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
    animation: null,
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
    animation: null,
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
    animation: null,
    zIndex: 13,
    position: { x: 120, y: 60 },
    size: { width: 760, height: 520 },
    onlyMaster: true,
  },
};

export const useWindowStore = create<WindowStoreState>((set, get) => {
  const clearAnimationTimer = (id: AppWindowId) => {
    const timer = animationTimers.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      animationTimers.delete(id);
    }
  };

  const finishAnimation = (id: AppWindowId, animation: Exclude<WindowAnimation, null>) => {
    animationTimers.delete(id);
    set((state) => {
      const win = state.windows[id];
      if (!win || win.animation !== animation) return state;
      return {
        windows: {
          ...state.windows,
          [id]: {
            ...win,
            animation: null,
            ...(animation === "minimize" ? { isMinimized: true } : {}),
          },
        },
      };
    });
  };

  const startAnimation = (
    id: AppWindowId,
    animation: Exclude<WindowAnimation, null>
  ) => {
    const reduceMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const delay = reduceMotion
      ? 0
      : animation === "minimize"
        ? MINIMIZE_ANIMATION_MS
        : RESTORE_ANIMATION_MS;
    animationTimers.set(
      id,
      window.setTimeout(() => finishAnimation(id, animation), delay)
    );
  };

  return {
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

      const before = get().windows[id];
      const restoring =
        before.isOpen &&
        (before.isMinimized ||
          before.animation === "minimize" ||
          before.animation === "restore");
      clearAnimationTimer(id);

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
              animation: restoring ? "restore" : null,
              zIndex: nextZ,
            },
          },
        };
      });

      if (restoring) startAnimation(id, "restore");
    },

    closeWindow: (id) => {
      clearAnimationTimer(id);
      set((state) => ({
        activeWindowId: state.activeWindowId === id ? null : state.activeWindowId,
        windows: {
          ...state.windows,
          [id]: {
            ...state.windows[id],
            isOpen: false,
            isMinimized: false,
            isMaximized: false,
            animation: null,
          },
        },
      }));
    },

    minimizeWindow: (id) => {
      const before = get().windows[id];
      if (!before.isOpen || before.isMinimized || before.animation === "minimize") {
        return;
      }
      clearAnimationTimer(id);

      set((state) => ({
        activeWindowId: state.activeWindowId === id ? null : state.activeWindowId,
        windows: {
          ...state.windows,
          [id]: {
            ...state.windows[id],
            isMinimized: false,
            animation: "minimize",
          },
        },
      }));

      startAnimation(id, "minimize");
    },

    toggleMaximizeWindow: (id) => {
      if (get().windows[id].animation === "minimize") return;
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
      });
    },

    focusWindow: (id) => {
      const before = get().windows[id];
      const shouldRestore =
        before.isMinimized || before.animation === "minimize";
      const keepRestoring = before.animation === "restore";

      if (before.animation === "minimize") clearAnimationTimer(id);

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
              animation:
                shouldRestore || keepRestoring ? "restore" : null,
              zIndex: nextZ,
            },
          },
        };
      });

      if (shouldRestore) startAnimation(id, "restore");
    },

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

    resetWindows: () => {
      Array.from(animationTimers.keys()).forEach(clearAnimationTimer);
      set({
        windows: INITIAL_WINDOWS,
        activeWindowId: null,
        topZIndex: 20,
      });
    },
  };
});
