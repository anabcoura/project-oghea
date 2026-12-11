import { create } from "zustand";

const CRT_STORAGE_KEY = "oghea_crt_enabled_v1";

function loadInitialCrt(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const raw = localStorage.getItem(CRT_STORAGE_KEY);
    if (raw === "false") return false;
    if (raw === "true") return true;
  } catch {
    // Ignora erro de storage
  }
  return true;
}

interface DisplayState {
  crtEnabled: boolean;
  setCrtEnabled: (enabled: boolean) => void;
  toggleCrt: () => void;
}

export const useDisplayStore = create<DisplayState>((set) => ({
  crtEnabled: loadInitialCrt(),

  setCrtEnabled: (enabled) => {
    try {
      localStorage.setItem(CRT_STORAGE_KEY, String(enabled));
    } catch {
      // Ignora erro de storage
    }
    set({ crtEnabled: enabled });
  },

  toggleCrt: () =>
    set((state) => {
      const next = !state.crtEnabled;
      try {
        localStorage.setItem(CRT_STORAGE_KEY, String(next));
      } catch {
        // Ignora erro de storage
      }
      return { crtEnabled: next };
    }),
}));
