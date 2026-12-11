import { create } from "zustand";

const SOUND_PREFS_KEY = "oghea_sound_prefs_v1";
const DEFAULT_VOLUME = 0.7;

function clampVolume(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function loadSoundPrefs(): { muted: boolean; volume: number } {
  try {
    const raw = localStorage.getItem(SOUND_PREFS_KEY);
    if (!raw) return { muted: false, volume: DEFAULT_VOLUME };
    const parsed = JSON.parse(raw) as { muted?: unknown; volume?: unknown };
    return {
      muted: parsed.muted === true,
      volume:
        typeof parsed.volume === "number"
          ? clampVolume(parsed.volume)
          : DEFAULT_VOLUME,
    };
  } catch {
    return { muted: false, volume: DEFAULT_VOLUME };
  }
}

function persistSoundPrefs(muted: boolean, volume: number) {
  try {
    localStorage.setItem(
      SOUND_PREFS_KEY,
      JSON.stringify({ muted, volume: clampVolume(volume) })
    );
  } catch {
    // Ignora quota ou storage bloqueado
  }
}

interface SoundStoreState {
  muted: boolean;
  volume: number;
  setMuted: (muted: boolean) => void;
  toggleMuted: () => void;
  setVolume: (volume: number) => void;
}

const initialPrefs = loadSoundPrefs();

export const useSoundStore = create<SoundStoreState>((set, get) => ({
  muted: initialPrefs.muted,
  volume: initialPrefs.volume,

  setMuted: (muted) => {
    set({ muted });
    persistSoundPrefs(muted, get().volume);
  },

  toggleMuted: () => {
    const nextMuted = !get().muted;
    set({ muted: nextMuted });
    persistSoundPrefs(nextMuted, get().volume);
  },

  setVolume: (volume) => {
    const nextVolume = clampVolume(volume);
    set({ volume: nextVolume });
    persistSoundPrefs(get().muted, nextVolume);
  },
}));
