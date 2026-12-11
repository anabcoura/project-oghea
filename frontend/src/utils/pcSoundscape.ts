import { useSoundStore } from "../stores/useSoundStore";

const POWER_CANDIDATES = [
  "/sounds/power_button.mp3",
  "/sounds/power_button.wav",
  "/sounds/power_button.ogg",
  "/sounds/power.mp3",
  "/sounds/power.wav",
] as const;

const STARTUP_CANDIDATES = [
  "/sounds/windows-xp-startup.mp3",
  "/sounds/startup.mp3",
  "/sounds/startup.wav",
  "/sounds/startup.ogg",
  "/sounds/xp_startup.mp3",
  "/sounds/xp_startup.wav",
] as const;

const SHUTDOWN_CANDIDATES = [
  "/sounds/windows-xp-shutdown.mp3",
  "/sounds/shutdown.mp3",
  "/sounds/shutdown.wav",
  "/sounds/shutdown.ogg",
  "/sounds/xp_shutdown.mp3",
  "/sounds/xp_shutdown.wav",
] as const;

const AMBIENT_CANDIDATES = [
  "/sounds/pc_ambient.mp3",
  "/sounds/pc_ambient.wav",
  "/sounds/pc_ambient.ogg",
  "/sounds/ambient.mp3",
  "/sounds/ambient.wav",
] as const;

const KEYBOARD_CANDIDATES = [
  "/sounds/keyboard-typing-sound-effect.mp3",
  "/sounds/keyboard.mp3",
  "/sounds/keyboard.wav",
  "/sounds/keyboard.ogg",
] as const;

const MOUSE_CANDIDATES = [
  "/sounds/mouse-clicking.mp3",
  "/sounds/mouse_click.mp3",
  "/sounds/mouse_click.wav",
  "/sounds/mouse.mp3",
  "/sounds/mouse.wav",
] as const;

const HDD_CANDIDATES = [
  "/sounds/hdd.mp3",
  "/sounds/hdd.wav",
  "/sounds/hdd.ogg",
  "/sounds/hdd_seek.mp3",
  "/sounds/hdd_seek.wav",
] as const;

interface KeystrokeSlice {
  startSec: number;
  durationSec: number;
  peak: number;
}

interface ParsedKeyboardBank {
  buffer: AudioBuffer;
  regular: KeystrokeSlice[];
  heavy: KeystrokeSlice[];
}

let parsedKeyboardBank: ParsedKeyboardBank | null = null;
let keyboardSliceCursor = 0;
let cachedMouseClickBuf: AudioBuffer | null = null;
let cachedMouseTrimOffsetSec: number | null = null;
let lastMouseClickAt = 0;
let realAmbientPlaying = false;
let prewarmedAmbientEl: HTMLAudioElement | null = null;

let sharedCtx: AudioContext | null = null;
const rawBytesCache = new Map<string, ArrayBuffer | null>();
const rawInflightCache = new Map<string, Promise<ArrayBuffer | null>>();
const decodedCache = new Map<string, AudioBuffer | null>();
const inflightCache = new Map<string, Promise<AudioBuffer | null>>();

function getSharedContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AudioContextClass = window.AudioContext;
  if (!AudioContextClass) return null;
  if (!sharedCtx || sharedCtx.state === "closed") {
    sharedCtx = new AudioContextClass();
    decodedCache.clear();
    parsedKeyboardBank = null;
    cachedMouseClickBuf = null;
    cachedMouseTrimOffsetSec = null;
  }
  void sharedCtx.resume().catch(() => undefined);
  return sharedCtx;
}

async function fetchFirstRawBytes(
  cacheKey: string,
  candidates: readonly string[]
): Promise<ArrayBuffer | null> {
  if (rawBytesCache.has(cacheKey)) {
    return rawBytesCache.get(cacheKey) ?? null;
  }
  const existing = rawInflightCache.get(cacheKey);
  if (existing) return existing;

  const promise = (async () => {
    for (const url of candidates) {
      try {
        const res = await fetch(url, { cache: "no-cache" });
        if (!res.ok) continue;
        const ct = (res.headers.get("content-type") ?? "").toLowerCase();
        if (ct.includes("text/html") || ct.includes("application/json")) {
          continue;
        }
        const arr = await res.arrayBuffer();
        if (arr.byteLength < 64) continue;
        rawBytesCache.set(cacheKey, arr);
        return arr;
      } catch {
        // Tenta proximo candidato
      }
    }
    rawBytesCache.set(cacheKey, null);
    return null;
  })();

  rawInflightCache.set(cacheKey, promise);
  try {
    return await promise;
  } finally {
    rawInflightCache.delete(cacheKey);
  }
}

async function loadFirstAvailable(
  cacheKey: string,
  candidates: readonly string[],
  ctx: AudioContext
): Promise<AudioBuffer | null> {
  if (decodedCache.has(cacheKey)) {
    return decodedCache.get(cacheKey) ?? null;
  }
  const existing = inflightCache.get(cacheKey);
  if (existing) return existing;

  const promise = (async () => {
    const raw = await fetchFirstRawBytes(cacheKey, candidates);
    if (!raw) {
      decodedCache.set(cacheKey, null);
      return null;
    }
    try {
      const buf = await ctx.decodeAudioData(raw.slice(0));
      decodedCache.set(cacheKey, buf);
      return buf;
    } catch {
      decodedCache.set(cacheKey, null);
      return null;
    }
  })();

  inflightCache.set(cacheKey, promise);
  try {
    return await promise;
  } finally {
    inflightCache.delete(cacheKey);
  }
}

/**
 * Extrai automaticamente cada batida individual de tecla de dentro do arquivo
 * `/sounds/keyboard-typing-sound-effect.mp3` para tocar 1 tecla real por keydown.
 */
function extractKeystrokeBank(buffer: AudioBuffer): ParsedKeyboardBank | null {
  const sr = buffer.sampleRate;
  const ch0 = buffer.getChannelData(0);
  const ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : null;
  const totalSamples = buffer.length;
  if (totalSamples < sr * 0.08) return null;

  const blockSize = Math.max(1, Math.floor(sr * 0.0025)); // janelas de 2.5ms
  const numBlocks = Math.floor(totalSamples / blockSize);
  const env = new Float32Array(numBlocks);
  let globalMax = 0;

  for (let b = 0; b < numBlocks; b += 1) {
    const start = b * blockSize;
    const end = Math.min(totalSamples, start + blockSize);
    let peak = 0;
    for (let i = start; i < end; i += 1) {
      const s = ch1
        ? Math.abs(ch0[i] + ch1[i]) * 0.5
        : Math.abs(ch0[i]);
      if (s > peak) peak = s;
    }
    env[b] = peak;
    if (peak > globalMax) globalMax = peak;
  }

  if (globalMax < 0.005) return null;

  // Estima ruido de fundo usando percentil ~25% e filtra apenas batidas cheias (ignora soltura fraca do dedo)
  const sorted = Array.from(env).sort((a, b) => a - b);
  const noiseFloor = sorted[Math.floor(sorted.length * 0.25)] ?? 0;
  const onsetThreshold = Math.max(noiseFloor * 4.0, globalMax * 0.25);

  const minGapBlocks = Math.max(20, Math.floor(0.115 / 0.0025)); // min 115ms entre teclas distintas
  const rawOnsets: { block: number; peak: number }[] = [];
  let lastOnsetBlock = -minGapBlocks;

  for (let b = 3; b < numBlocks - 16; b += 1) {
    if (b - lastOnsetBlock < minGapBlocks) continue;
    const cur = env[b];
    if (cur < onsetThreshold) continue;

    const pre = Math.min(env[b - 1], env[b - 2], env[b - 3]);
    if (cur < pre * 1.6) continue;

    let localPeak = cur;
    const lookAhead = Math.min(numBlocks - 1, b + 12);
    for (let j = b + 1; j <= lookAhead; j += 1) {
      if (env[j] > localPeak) localPeak = env[j];
    }

    rawOnsets.push({ block: b, peak: localPeak });
    lastOnsetBlock = b;
  }

  if (rawOnsets.length === 0) {
    return {
      buffer,
      regular: [{ startSec: 0, durationSec: Math.min(0.12, buffer.duration), peak: globalMax }],
      heavy: [{ startSec: 0, durationSec: Math.min(0.14, buffer.duration), peak: globalMax }],
    };
  }

  const slices: KeystrokeSlice[] = [];
  for (let i = 0; i < rawOnsets.length; i += 1) {
    const onset = rawOnsets[i];
    const nextOnset = rawOnsets[i + 1];
    // Recua 5ms antes do transiente para preservar 100% do ataque original da tecla
    const startSec = Math.max(0, (onset.block - 2) * 0.0025);
    const maxAllowedEnd = nextOnset
      ? (nextOnset.block - 2) * 0.0025 - 0.006
      : buffer.duration;
    const availableGap = maxAllowedEnd - startSec;
    if (availableGap < 0.07 && rawOnsets.length > 3) {
      continue;
    }
    if (availableGap <= 0.03) {
      continue;
    }

    const durationSec = Math.min(0.135, availableGap);
    slices.push({
      startSec,
      durationSec,
      peak: onset.peak,
    });
  }

  const usable =
    slices.length > 0
      ? slices
      : [
          {
            startSec: Math.max(0, (rawOnsets[0].block - 2) * 0.0025),
            durationSec: Math.min(0.12, buffer.duration),
            peak: rawOnsets[0].peak,
          },
        ];

  const byStrength = [...usable].sort((a, b) => b.peak - a.peak);
  const heavyCount = Math.max(1, Math.min(5, Math.ceil(byStrength.length * 0.25)));
  const heavy = byStrength.slice(0, heavyCount);
  const regular = usable.length > 2 ? usable : byStrength;

  return { buffer, regular, heavy };
}

async function ensureKeyboardBank(ctx: AudioContext): Promise<ParsedKeyboardBank | null> {
  if (parsedKeyboardBank) return parsedKeyboardBank;
  const buf = await loadFirstAvailable("keyboard", KEYBOARD_CANDIDATES, ctx);
  if (!buf) return null;
  parsedKeyboardBank = extractKeystrokeBank(buf);
  return parsedKeyboardBank;
}

export async function prefetchPcSoundBytes(): Promise<void> {
  if (typeof window !== "undefined" && !prewarmedAmbientEl) {
    const el = new Audio(AMBIENT_CANDIDATES[0]);
    el.preload = "auto";
    el.loop = true;
    prewarmedAmbientEl = el;
  }
  await Promise.all([
    fetchFirstRawBytes("power", POWER_CANDIDATES),
    fetchFirstRawBytes("startup", STARTUP_CANDIDATES),
    fetchFirstRawBytes("shutdown", SHUTDOWN_CANDIDATES),
    fetchFirstRawBytes("keyboard", KEYBOARD_CANDIDATES),
    fetchFirstRawBytes("mouse", MOUSE_CANDIDATES),
    fetchFirstRawBytes("hdd", HDD_CANDIDATES),
  ]);
}

export async function preloadPcSounds(): Promise<void> {
  const ctx = getSharedContext();
  if (!ctx) return;
  await Promise.all([
    loadFirstAvailable("power", POWER_CANDIDATES, ctx),
    loadFirstAvailable("startup", STARTUP_CANDIDATES, ctx),
    loadFirstAvailable("shutdown", SHUTDOWN_CANDIDATES, ctx),
    ensureKeyboardBank(ctx),
    loadFirstAvailable("mouse", MOUSE_CANDIDATES, ctx),
    loadFirstAvailable("hdd", HDD_CANDIDATES, ctx),
  ]);
}

function createWhiteNoise(ctx: AudioContext, seconds: number): AudioBuffer {
  const len = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  const fade = Math.min(Math.floor(ctx.sampleRate * 0.02), Math.floor(len / 8));
  for (let i = 0; i < fade; i += 1) {
    const w = i / fade;
    data[i] *= w;
    data[len - 1 - i] *= w;
  }
  return buf;
}

function createBrownNoise(ctx: AudioContext, seconds: number): AudioBuffer {
  const len = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i += 1) {
    const white = Math.random() * 2 - 1;
    last = (last + 0.02 * white) / 1.02;
    data[i] = last * 3.2;
  }
  const fade = Math.min(Math.floor(ctx.sampleRate * 0.04), Math.floor(len / 8));
  for (let i = 0; i < fade; i += 1) {
    const w = i / fade;
    data[i] *= w;
    data[len - 1 - i] *= w;
  }
  return buf;
}

/**
 * 1. Som tatil de apertar o botao Power mecanico do gabinete ATX + spin-up inicial do HD.
 */
export function playPowerButtonPress(): void {
  const prefs = useSoundStore.getState();
  if (prefs.muted || prefs.volume <= 0) return;
  const ctx = getSharedContext();
  if (!ctx) return;

  const master = ctx.createGain();
  master.gain.value = prefs.volume * 0.42;
  master.connect(ctx.destination);

  const customBuf = decodedCache.get("power");
  if (customBuf) {
    const src = ctx.createBufferSource();
    src.buffer = customBuf;
    src.connect(master);
    src.start();
    return;
  }
  if (rawBytesCache.get("power")) {
    void loadFirstAvailable("power", POWER_CANDIDATES, ctx).then((buf) => {
      if (!buf) return;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(master);
      src.start();
    });
    return;
  }

  const now = ctx.currentTime;

  // Estalo mecanico da tecla plastica afundando (press-in)
  const clickNoise = ctx.createBufferSource();
  clickNoise.buffer = createWhiteNoise(ctx, 0.025);
  const clickFilter = ctx.createBiquadFilter();
  clickFilter.type = "bandpass";
  clickFilter.frequency.value = 1850;
  clickFilter.Q.value = 1.6;
  const clickGain = ctx.createGain();
  clickGain.gain.setValueAtTime(0.0001, now);
  clickGain.gain.exponentialRampToValueAtTime(0.95, now + 0.002);
  clickGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.022);
  clickNoise.connect(clickFilter).connect(clickGain).connect(master);
  clickNoise.start(now);

  // Impacto grave no gabinete (bottom-out thud)
  const thud = ctx.createOscillator();
  thud.type = "sine";
  thud.frequency.setValueAtTime(145, now + 0.004);
  thud.frequency.exponentialRampToValueAtTime(46, now + 0.075);
  const thudGain = ctx.createGain();
  thudGain.gain.setValueAtTime(0.0001, now + 0.004);
  thudGain.gain.exponentialRampToValueAtTime(0.75, now + 0.01);
  thudGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);
  thud.connect(thudGain).connect(master);
  thud.start(now + 0.004);
  thud.stop(now + 0.095);

  // Segundo clique metalico da trava da mola (latch catch em ~52ms)
  const latchNoise = ctx.createBufferSource();
  latchNoise.buffer = createWhiteNoise(ctx, 0.018);
  const latchFilter = ctx.createBiquadFilter();
  latchFilter.type = "bandpass";
  latchFilter.frequency.value = 3100;
  latchFilter.Q.value = 2.2;
  const latchGain = ctx.createGain();
  latchGain.gain.setValueAtTime(0.0001, now + 0.052);
  latchGain.gain.exponentialRampToValueAtTime(0.65, now + 0.054);
  latchGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.068);
  latchNoise.connect(latchFilter).connect(latchGain).connect(master);
  latchNoise.start(now + 0.052);

  // Spin-up sutil do motor do HD 7200 RPM subindo rotacao
  const spin = ctx.createOscillator();
  spin.type = "triangle";
  spin.frequency.setValueAtTime(95, now + 0.08);
  spin.frequency.exponentialRampToValueAtTime(360, now + 1.45);
  const spinFilter = ctx.createBiquadFilter();
  spinFilter.type = "lowpass";
  spinFilter.frequency.value = 520;
  const spinGain = ctx.createGain();
  spinGain.gain.setValueAtTime(0.0001, now + 0.08);
  spinGain.gain.exponentialRampToValueAtTime(0.09, now + 0.45);
  spinGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.55);
  spin.connect(spinFilter).connect(spinGain).connect(master);
  spin.start(now + 0.08);
  spin.stop(now + 1.6);
}

/**
 * 2. Som de entrada / Startup estilo Windows XP (usa /sounds/startup.* se existir,
 * ou sintetiza a progressao polifonica quente estilo Rhodes + Pad de 2001).
 */
export function playXpStartupSound(): void {
  const prefs = useSoundStore.getState();
  if (prefs.muted || prefs.volume <= 0) return;
  const ctx = getSharedContext();
  if (!ctx) return;

  const fileMaster = ctx.createGain();
  fileMaster.gain.value = prefs.volume * 0.58;
  fileMaster.connect(ctx.destination);

  const master = ctx.createGain();
  master.gain.value = prefs.volume * 0.34;
  master.connect(ctx.destination);

  const playSynth = () => {
    const now = ctx.currentTime + 0.04;

    // Delay estereo curto para dar ambiencia "glassy" estilo Brian Eno / XP
    const delay = ctx.createDelay();
    delay.delayTime.value = 0.19;
    const delayFeedback = ctx.createGain();
    delayFeedback.gain.value = 0.26;
    const delayWet = ctx.createGain();
    delayWet.gain.value = 0.24;
    delay.connect(delayFeedback);
    delayFeedback.connect(delay);
    delay.connect(delayWet).connect(master);

    const playNote = (
      freq: number,
      offset: number,
      duration: number,
      level: number,
      isBass = false
    ) => {
      const t = now + offset;
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      osc1.type = isBass ? "sine" : "triangle";
      osc2.type = "sine";
      osc1.frequency.setValueAtTime(freq, t);
      osc2.frequency.setValueAtTime(isBass ? freq * 2 : freq * 2.002, t);

      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(isBass ? 420 : freq * 4.5, t);
      lp.frequency.exponentialRampToValueAtTime(
        isBass ? 220 : freq * 1.6,
        t + duration
      );

      const g1 = ctx.createGain();
      const g2 = ctx.createGain();
      g1.gain.setValueAtTime(0.0001, t);
      g1.gain.exponentialRampToValueAtTime(level, t + (isBass ? 0.05 : 0.02));
      g1.gain.exponentialRampToValueAtTime(0.0001, t + duration);

      g2.gain.setValueAtTime(0.0001, t);
      g2.gain.exponentialRampToValueAtTime(level * 0.28, t + 0.012);
      g2.gain.exponentialRampToValueAtTime(0.0001, t + duration * 0.55);

      osc1.connect(g1).connect(lp);
      osc2.connect(g2).connect(lp);
      lp.connect(master);
      if (!isBass) lp.connect(delay);

      osc1.start(t);
      osc2.start(t);
      osc1.stop(t + duration + 0.05);
      osc2.stop(t + duration + 0.05);
    };

    // Frase melodica e acordes em Mi bemol maior (estilo Windows XP Startup)
    // Arpejo rapido inicial Eb5 -> Bb4 -> Ab5 -> Eb5 + cama harmonica
    playNote(155.56, 0.0, 1.9, 0.42, true); // Eb3 bass
    playNote(622.25, 0.0, 1.25, 0.34); // Eb5
    playNote(466.16, 0.23, 1.15, 0.3); // Bb4
    playNote(830.61, 0.48, 1.55, 0.38); // Ab5
    playNote(622.25, 0.86, 1.5, 0.32); // Eb5

    // Segundo acorde: Abmaj7 / Bb -> resolucao quente em Ebmaj7
    playNote(116.54, 1.15, 2.5, 0.4, true); // Bb2 bass
    playNote(415.3, 1.15, 1.7, 0.24); // Ab4
    playNote(523.25, 1.18, 1.7, 0.22); // C5
    playNote(783.99, 1.38, 1.8, 0.32); // G5

    // Resolucao final sustentada em Eb maior
    playNote(155.56, 1.95, 2.7, 0.45, true); // Eb3 bass
    playNote(311.13, 1.95, 2.5, 0.24); // Eb4
    playNote(392.0, 1.97, 2.5, 0.24); // G4
    playNote(466.16, 1.99, 2.6, 0.26); // Bb4
    playNote(622.25, 2.02, 2.7, 0.3); // Eb5
  };

  if (decodedCache.has("startup")) {
    const buf = decodedCache.get("startup");
    if (buf) {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(fileMaster);
      src.start();
      return;
    }
    playSynth();
    return;
  }

  void loadFirstAvailable("startup", STARTUP_CANDIDATES, ctx).then((buf) => {
    if (buf) {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(fileMaster);
      src.start();
    } else {
      playSynth();
    }
  });
}

/**
 * 2b. Som de Logoff / Shutdown do OgOS XP (usa /sounds/windows-xp-shutdown.mp3).
 */
export function playXpShutdownSound(): void {
  const prefs = useSoundStore.getState();
  if (prefs.muted || prefs.volume <= 0) return;
  const ctx = getSharedContext();
  if (!ctx) return;

  const fileMaster = ctx.createGain();
  fileMaster.gain.value = prefs.volume * 0.58;
  fileMaster.connect(ctx.destination);

  const playSynthFallback = () => {
    const synthMaster = ctx.createGain();
    synthMaster.gain.value = prefs.volume * 0.32;
    synthMaster.connect(ctx.destination);

    const now = ctx.currentTime + 0.03;
    const notes: [number, number, number, number][] = [
      [830.61, 0.0, 0.9, 0.34], // Ab5
      [622.25, 0.24, 0.95, 0.32], // Eb5
      [466.16, 0.5, 1.1, 0.3], // Bb4
      [311.13, 0.82, 1.8, 0.36], // Eb4
      [155.56, 0.82, 1.9, 0.38], // Eb3
    ];
    for (const [freq, offset, dur, lvl] of notes) {
      const t = now + offset;
      const osc = ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, t);
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(freq * 3.2, t);
      lp.frequency.exponentialRampToValueAtTime(freq * 1.2, t + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(lvl, t + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(g).connect(lp).connect(synthMaster);
      osc.start(t);
      osc.stop(t + dur + 0.05);
    }
  };

  if (decodedCache.has("shutdown")) {
    const buf = decodedCache.get("shutdown");
    if (buf) {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(fileMaster);
      src.start();
      return;
    }
    playSynthFallback();
    return;
  }

  void loadFirstAvailable("shutdown", SHUTDOWN_CANDIDATES, ctx).then((buf) => {
    if (buf) {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(fileMaster);
      src.start();
    } else {
      playSynthFallback();
    }
  });
}

/**
 * Cria um buffer deterministico, limpo e curto para o clique sutil de mouse,
 * evitando variacao aleatoria brusca ou acumulo de nos de audio.
 */
function getCleanMouseClickBuffer(ctx: AudioContext): AudioBuffer {
  if (cachedMouseClickBuf) return cachedMouseClickBuf;
  const sr = ctx.sampleRate;
  const dur = 0.009;
  const len = Math.max(16, Math.floor(sr * dur));
  const buf = ctx.createBuffer(1, len, sr);
  const data = buf.getChannelData(0);

  let lp = 0;
  for (let i = 0; i < len; i += 1) {
    const t = i / sr;
    const env =
      Math.exp(-t * 620) * Math.sin(Math.min(1, i / (sr * 0.0008)) * (Math.PI / 2));
    const impulse =
      Math.sin(2 * Math.PI * 1950 * t) * 0.55 +
      Math.sin(2 * Math.PI * 3150 * t) * 0.3 +
      Math.sin(2 * Math.PI * 920 * t) * 0.25;
    lp = lp * 0.35 + impulse * 0.65;
    data[i] = lp * env;
  }

  cachedMouseClickBuf = buf;
  return buf;
}

/**
 * Detecta eventual silencio inicial de encoder MP3 para que o clique do arquivo
 * `/sounds/mouse-clicking.mp3` saia com 0ms de atraso no instante do mousedown.
 */
function getMouseBufferOffsetSec(buf: AudioBuffer): number {
  if (cachedMouseTrimOffsetSec !== null) return cachedMouseTrimOffsetSec;
  const ch0 = buf.getChannelData(0);
  let peak = 0;
  for (let i = 0; i < ch0.length; i += 1) {
    const a = Math.abs(ch0[i]);
    if (a > peak) peak = a;
  }
  const thresh = Math.max(0.004, peak * 0.08);
  let firstIdx = 0;
  for (let i = 0; i < ch0.length; i += 1) {
    if (Math.abs(ch0[i]) >= thresh) {
      firstIdx = i;
      break;
    }
  }
  const preRoll = Math.floor(buf.sampleRate * 0.0015);
  cachedMouseTrimOffsetSec = Math.max(0, firstIdx - preRoll) / buf.sampleRate;
  return cachedMouseTrimOffsetSec;
}

/**
 * Clique de mouse: usa `/sounds/mouse-clicking.mp3` com 0ms de latencia
 * (ou o micro-pulso deterministico como fallback se o arquivo nao existir).
 */
export function playSubtleMouseClick(): void {
  const prefs = useSoundStore.getState();
  if (prefs.muted || prefs.volume <= 0) return;
  const wallNow = performance.now();
  if (wallNow - lastMouseClickAt < 40) return;
  lastMouseClickAt = wallNow;

  const ctx = getSharedContext();
  if (!ctx) return;

  const playRealMouse = (buf: AudioBuffer) => {
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = 0.98 + Math.random() * 0.04;

    const g = ctx.createGain();
    g.gain.value = prefs.volume * 0.48;

    src.connect(g).connect(ctx.destination);
    src.onended = () => {
      g.disconnect();
    };
    src.start(0, getMouseBufferOffsetSec(buf));
  };

  if (decodedCache.has("mouse")) {
    const customBuf = decodedCache.get("mouse");
    if (customBuf) {
      playRealMouse(customBuf);
      return;
    }
  } else {
    void loadFirstAvailable("mouse", MOUSE_CANDIDATES, ctx).then((buf) => {
      if (buf) playRealMouse(buf);
    });
    if (rawBytesCache.get("mouse")) {
      return;
    }
  }

  if (ctx.state !== "running") return;

  const src = ctx.createBufferSource();
  src.buffer = getCleanMouseClickBuffer(ctx);

  const g = ctx.createGain();
  g.gain.value = prefs.volume * 0.055;

  src.connect(g).connect(ctx.destination);
  src.onended = () => {
    g.disconnect();
  };
  src.start();
}

function playRecordedKeystrokeSlice(
  ctx: AudioContext,
  bank: ParsedKeyboardBank,
  key: string,
  volume: number
): void {
  const isSpace = key === " ";
  const isBigKey = isSpace || key === "Enter" || key === "Backspace";
  const pool = isBigKey ? bank.heavy : bank.regular;
  if (pool.length === 0) return;

  // Avanca o cursor com salto aleatorio para nunca repetir o mesmo slice seguido
  const step = 1 + Math.floor(Math.random() * Math.max(1, Math.min(3, pool.length - 1)));
  keyboardSliceCursor = (keyboardSliceCursor + step) % pool.length;
  const slice = pool[keyboardSliceCursor];

  const now = ctx.currentTime;
  const rate = isSpace
    ? 0.89 + Math.random() * 0.05
    : isBigKey
      ? 0.93 + Math.random() * 0.06
      : 0.96 + Math.random() * 0.08;

  const playDur = slice.durationSec / rate;
  const norm = Math.min(2.1, 0.65 / Math.max(0.18, slice.peak));
  const targetGain = volume * 0.44 * norm * (0.9 + Math.random() * 0.18);

  const src = ctx.createBufferSource();
  src.buffer = bank.buffer;
  src.playbackRate.value = rate;

  const g = ctx.createGain();
  const fadeOutStart = Math.max(0.012, playDur - 0.018);
  g.gain.setValueAtTime(0.0001, now);
  g.gain.linearRampToValueAtTime(targetGain, now + 0.0018);
  g.gain.setValueAtTime(targetGain, now + fadeOutStart);
  g.gain.exponentialRampToValueAtTime(0.0001, now + playDur);

  src.connect(g).connect(ctx.destination);
  src.start(now, slice.startSec, slice.durationSec + 0.01);
  src.stop(now + playDur + 0.005);
}

/**
 * Som de teclado: usa diretamente os slices reais extraidos de
 * `/sounds/keyboard-typing-sound-effect.mp3` (ou sintese de membrana como fallback).
 */
export function playSubtleKeyPress(key: string): void {
  const prefs = useSoundStore.getState();
  if (prefs.muted || prefs.volume <= 0) return;
  const ctx = getSharedContext();
  if (!ctx) return;

  if (parsedKeyboardBank) {
    playRecordedKeystrokeSlice(ctx, parsedKeyboardBank, key, prefs.volume);
    return;
  }

  if (!decodedCache.has("keyboard")) {
    void ensureKeyboardBank(ctx).then((bank) => {
      if (bank) {
        playRecordedKeystrokeSlice(ctx, bank, key, prefs.volume);
      }
    });
    if (rawBytesCache.get("keyboard")) {
      return;
    }
  }

  const now = ctx.currentTime;
  const isSpace = key === " ";
  const isBigKey = isSpace || key === "Enter" || key === "Backspace" || key === "Shift";
  const seed = (key.charCodeAt(0) || 65) + Math.floor(Math.random() * 5);
  const pitchJitter = ((seed % 11) - 5) * 0.022;
  const velJitter = 0.86 + Math.random() * 0.26;

  const out = ctx.createGain();
  out.gain.value = prefs.volume * velJitter * (isSpace ? 0.145 : isBigKey ? 0.125 : 0.105);
  out.connect(ctx.destination);

  // 1. Cupula de borracha amortecendo no fundo (rubber dome mushy bottom-out)
  const dome = ctx.createOscillator();
  dome.type = "triangle";
  const startFreq = (isSpace ? 175 : isBigKey ? 190 : 225) * (1 + pitchJitter);
  const endFreq = (isSpace ? 68 : isBigKey ? 76 : 92) * (1 + pitchJitter);
  dome.frequency.setValueAtTime(startFreq, now);
  dome.frequency.exponentialRampToValueAtTime(endFreq, now + 0.028);

  const domeLp = ctx.createBiquadFilter();
  domeLp.type = "lowpass";
  domeLp.frequency.value = 460;

  const domeGain = ctx.createGain();
  domeGain.gain.setValueAtTime(0.0001, now);
  // Ataque macio (~4ms) tipico de membrana de borracha, nao estalo seco de switch mecanico
  domeGain.gain.exponentialRampToValueAtTime(0.95, now + 0.0042);
  domeGain.gain.exponentialRampToValueAtTime(0.0001, now + (isBigKey ? 0.036 : 0.028));
  dome.connect(domeLp).connect(domeGain).connect(out);
  dome.start(now);
  dome.stop(now + 0.042);

  // 2. Corpo oco da tecla de plastico ABS batendo na bandeja da membrana
  const plasticNoise = ctx.createBufferSource();
  plasticNoise.buffer = createBrownNoise(ctx, isBigKey ? 0.042 : 0.03);

  const bodyBp = ctx.createBiquadFilter();
  bodyBp.type = "bandpass";
  bodyBp.frequency.value = (isSpace ? 430 : isBigKey ? 500 : 610) * (1 + pitchJitter);
  bodyBp.Q.value = isSpace ? 1.4 : 1.05;

  // Lowpass íngreme tira o brilho agudo para nunca soar como switch mecanico clicky
  const muffledLp = ctx.createBiquadFilter();
  muffledLp.type = "lowpass";
  muffledLp.frequency.value = isSpace ? 920 : 1080;

  const noiseGain = ctx.createGain();
  noiseGain.gain.setValueAtTime(0.0001, now);
  noiseGain.gain.exponentialRampToValueAtTime(0.85, now + 0.0035);
  noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + (isBigKey ? 0.034 : 0.024));

  plasticNoise.connect(bodyBp).connect(muffledLp).connect(noiseGain).connect(out);
  plasticNoise.start(now);

  // 3. Leve ressonancia do arame estabilizador da barra de espaco / teclas grandes
  if (isSpace || isBigKey) {
    const rattle = ctx.createOscillator();
    rattle.type = "sine";
    rattle.frequency.setValueAtTime(isSpace ? 340 : 395, now + 0.008);
    rattle.frequency.exponentialRampToValueAtTime(isSpace ? 210 : 250, now + 0.032);
    const rattleGain = ctx.createGain();
    rattleGain.gain.setValueAtTime(0.0001, now + 0.008);
    rattleGain.gain.exponentialRampToValueAtTime(isSpace ? 0.34 : 0.2, now + 0.012);
    rattleGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.035);
    rattle.connect(rattleGain).connect(out);
    rattle.start(now + 0.008);
    rattle.stop(now + 0.04);
  }
}

/**
 * Retorno suave da tecla plastica subindo de volta na membrana (keyup).
 */
export function playSubtleKeyRelease(key: string): void {
  // Se o banco real de teclado (keyboard-typing-sound-effect.mp3) esta ativo,
  // cada slice gravado ja inclui a acustica completa da tecla.
  if (parsedKeyboardBank || rawBytesCache.get("keyboard")) return;

  const prefs = useSoundStore.getState();
  if (prefs.muted || prefs.volume <= 0) return;
  const ctx = getSharedContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const isSpace = key === " ";
  const src = ctx.createBufferSource();
  src.buffer = createBrownNoise(ctx, 0.02);

  const bp = ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = isSpace ? 460 : 590 + ((key.charCodeAt(0) || 65) % 7) * 24;
  bp.Q.value = 1.2;

  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 980;

  const g = ctx.createGain();
  const peak = prefs.volume * (isSpace ? 0.052 : 0.034);
  g.gain.setValueAtTime(0.0001, now);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), now + 0.0028);
  g.gain.exponentialRampToValueAtTime(0.0001, now + 0.018);

  src.connect(bp).connect(lp).connect(g).connect(ctx.destination);
  src.start(now);
}

/**
 * Micro-grao seco e nao-tonal (sem osciladores nem filtros ressonantes que soem
 * como "bipes estranhos"), em volume super discreto abaixo do cooler do gabinete.
 */
function scheduleSubtleHddGrain(
  ctx: AudioContext,
  dest: AudioNode,
  when: number,
  intensity = 1
): void {
  const src = ctx.createBufferSource();
  src.buffer = createBrownNoise(ctx, 0.009);

  const bp = ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = 340 + Math.random() * 140;
  bp.Q.value = 0.65;

  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 680;

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, when);
  g.gain.linearRampToValueAtTime(0.55 * intensity, when + 0.0015);
  g.gain.exponentialRampToValueAtTime(0.0001, when + 0.008);

  src.connect(bp).connect(lp).connect(g).connect(dest);
  src.start(when);
}

/**
 * Leitura discreta do HD: se existir `/sounds/hdd.*`, toca o arquivo real;
 * caso contrario, faz um murmúrio seco super sutil (mais baixo que a ventoinha).
 */
export function playMechanicalHddBurst(): void {
  const prefs = useSoundStore.getState();
  if (prefs.muted || prefs.volume <= 0) return;
  const ctx = getSharedContext();
  if (!ctx || ctx.state !== "running") return;

  const customHdd = decodedCache.get("hdd");
  if (customHdd) {
    const g = ctx.createGain();
    g.gain.value = prefs.volume * 0.16;
    g.connect(ctx.destination);
    const src = ctx.createBufferSource();
    src.buffer = customHdd;
    src.connect(g);
    src.onended = () => g.disconnect();
    src.start();
    return;
  }

  // Se o audio ambiente real do Emily is Away (pc_ambient.mp3) ja esta tocando,
  // nao sobrepoe sintese artificial por cima da gravacao original.
  if (realAmbientPlaying) return;

  const master = ctx.createGain();
  master.gain.value = prefs.volume * 0.032;
  master.connect(ctx.destination);

  let cursor = ctx.currentTime + 0.01;
  const steps = 3 + Math.floor(Math.random() * 4);
  for (let i = 0; i < steps; i += 1) {
    scheduleSubtleHddGrain(ctx, master, cursor, 0.75 + Math.random() * 0.25);
    cursor += 0.024 + Math.random() * 0.038;
  }

  const cleanupMs = Math.ceil((cursor - ctx.currentTime + 0.08) * 1000);
  window.setTimeout(() => {
    master.disconnect();
  }, cleanupMs);
}

/**
 * Agenda atividade rara e muito sutil do HD (a cada 20-40s), sem sustos ou bipes.
 */
export function startMechanicalHddActivity(): () => void {
  let stopped = false;
  let timer: number | null = null;

  const scheduleNext = (initial = false) => {
    if (stopped) return;
    const waitMs = initial
      ? 12000 + Math.random() * 12000
      : 20000 + Math.random() * 20000;
    timer = window.setTimeout(() => {
      if (stopped) return;
      playMechanicalHddBurst();
      scheduleNext(false);
    }, waitMs);
  };

  scheduleNext(true);

  return () => {
    stopped = true;
    if (timer !== null) {
      window.clearTimeout(timer);
    }
  };
}

/**
 * 3. Ambiente constante de PC antigo ligado (estilo Emily is Away - Windows XP Ambient Sound):
 *    Se `/sounds/pc_ambient.*` existir, faz loop continuo do arquivo real;
 *    caso contrario, mantem o som sintetizado de cooler + fonte + cliques ocasionais de HD.
 */
export interface PcAmbienceHandle {
  setVolume: (muted: boolean, volume: number) => void;
  stop: () => void;
}

export function startPcAmbience(): PcAmbienceHandle {
  const prefs = useSoundStore.getState();
  let stopped = false;
  let currentMuted = prefs.muted;
  let currentVolume = prefs.volume;

  const targetHtmlVolume = (muted: boolean, vol: number) =>
    muted || vol <= 0 ? 0 : Math.min(1, Math.max(0, vol * 0.55));

  // Usa HTMLAudioElement com streaming progressivo para tocar os ~9m39s reais
  // do Emily is Away (pc_ambient.mp3 ja cortado sem logon/logoff) instantaneamente
  // e sem alocar ~220MB de RAM no decodeAudioData.
  const audioEl = prewarmedAmbientEl ?? new Audio(AMBIENT_CANDIDATES[0]);
  prewarmedAmbientEl = null;
  audioEl.loop = true;
  audioEl.preload = "auto";
  audioEl.volume = 0;

  let fadeTimer: number | null = null;
  let fallbackHandle: PcAmbienceHandle | null = null;

  const startProceduralFallback = () => {
    realAmbientPlaying = false;
    if (stopped || fallbackHandle) return;
    const ctx = getSharedContext();
    if (!ctx) return;

    const master = ctx.createGain();
    const targetGain = (muted: boolean, vol: number) =>
      muted || vol <= 0 ? 0.0001 : vol * 0.17;
    master.gain.setValueAtTime(0.0001, ctx.currentTime);
    master.gain.setTargetAtTime(
      targetGain(currentMuted, currentVolume),
      ctx.currentTime,
      0.35
    );
    master.connect(ctx.destination);

    const stoppableNodes: AudioScheduledSourceNode[] = [];
    const now = ctx.currentTime;

    const fan = ctx.createBufferSource();
    fan.buffer = createBrownNoise(ctx, 4);
    fan.loop = true;
    const fanLp = ctx.createBiquadFilter();
    fanLp.type = "lowpass";
    fanLp.frequency.value = 260;
    const fanGain = ctx.createGain();
    fanGain.gain.value = 0.28;
    fan.connect(fanLp).connect(fanGain).connect(master);
    fan.start(now);
    stoppableNodes.push(fan);

    const air = ctx.createBufferSource();
    air.buffer = createWhiteNoise(ctx, 3);
    air.loop = true;
    const airBp = ctx.createBiquadFilter();
    airBp.type = "bandpass";
    airBp.frequency.value = 620;
    airBp.Q.value = 0.6;
    const airGain = ctx.createGain();
    airGain.gain.value = 0.032;
    air.connect(airBp).connect(airGain).connect(master);
    air.start(now);
    stoppableNodes.push(air);

    const hum = ctx.createOscillator();
    hum.type = "sine";
    hum.frequency.value = 120;
    const humGain = ctx.createGain();
    humGain.gain.value = 0.026;
    hum.connect(humGain).connect(master);
    hum.start(now);
    stoppableNodes.push(hum);

    fallbackHandle = {
      setVolume: (m, v) => {
        master.gain.setTargetAtTime(targetGain(m, v), ctx.currentTime, 0.06);
      },
      stop: () => {
        master.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.12);
        window.setTimeout(() => {
          for (const node of stoppableNodes) {
            try {
              node.stop();
            } catch {
              // Ignora se ja parou
            }
          }
          master.disconnect();
        }, 250);
      },
    };
  };

  audioEl.onerror = () => {
    startProceduralFallback();
  };

  void audioEl
    .play()
    .then(() => {
      if (stopped) {
        audioEl.pause();
        return;
      }
      realAmbientPlaying = true;
      let step = 0;
      const totalSteps = 12;
      fadeTimer = window.setInterval(() => {
        if (stopped) {
          if (fadeTimer !== null) window.clearInterval(fadeTimer);
          return;
        }
        step += 1;
        const ratio = Math.min(1, step / totalSteps);
        audioEl.volume = targetHtmlVolume(currentMuted, currentVolume) * ratio;
        if (step >= totalSteps && fadeTimer !== null) {
          window.clearInterval(fadeTimer);
          fadeTimer = null;
        }
      }, 45);
    })
    .catch(() => {
      startProceduralFallback();
    });

  return {
    setVolume: (muted, volume) => {
      if (stopped) return;
      currentMuted = muted;
      currentVolume = volume;
      if (fallbackHandle) {
        fallbackHandle.setVolume(muted, volume);
      } else {
        if (fadeTimer !== null) {
          window.clearInterval(fadeTimer);
          fadeTimer = null;
        }
        audioEl.volume = targetHtmlVolume(muted, volume);
      }
    },
    stop: () => {
      if (stopped) return;
      stopped = true;
      realAmbientPlaying = false;
      if (fadeTimer !== null) {
        window.clearInterval(fadeTimer);
        fadeTimer = null;
      }
      if (fallbackHandle) {
        fallbackHandle.stop();
        return;
      }
      audioEl.pause();
      audioEl.removeAttribute("src");
      audioEl.load();
    },
  };
}
