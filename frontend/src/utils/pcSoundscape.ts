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

export async function prefetchPcSoundBytes(): Promise<void> {
  await Promise.all([
    fetchFirstRawBytes("power", POWER_CANDIDATES),
    fetchFirstRawBytes("startup", STARTUP_CANDIDATES),
    fetchFirstRawBytes("shutdown", SHUTDOWN_CANDIDATES),
    fetchFirstRawBytes("ambient", AMBIENT_CANDIDATES),
  ]);
}

export async function preloadPcSounds(): Promise<void> {
  const ctx = getSharedContext();
  if (!ctx) return;
  await Promise.all([
    loadFirstAvailable("power", POWER_CANDIDATES, ctx),
    loadFirstAvailable("startup", STARTUP_CANDIDATES, ctx),
    loadFirstAvailable("shutdown", SHUTDOWN_CANDIDATES, ctx),
    loadFirstAvailable("ambient", AMBIENT_CANDIDATES, ctx),
  ]);
}

function createWhiteNoise(ctx: AudioContext, seconds: number): AudioBuffer {
  const len = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i += 1) {
    data[i] = Math.random() * 2 - 1;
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
 * Foley sutil de mouse e teclado (estilo Emily is Away) quando o usuario interage.
 */
export function playSubtleMouseClick(isUp = false): void {
  const prefs = useSoundStore.getState();
  if (prefs.muted || prefs.volume <= 0) return;
  const ctx = getSharedContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = createWhiteNoise(ctx, 0.012);
  const bp = ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = isUp ? 3400 : 2500;
  bp.Q.value = 2.0;

  const g = ctx.createGain();
  const peak = prefs.volume * (isUp ? 0.045 : 0.08);
  g.gain.setValueAtTime(0.0001, now);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), now + 0.0015);
  g.gain.exponentialRampToValueAtTime(0.0001, now + 0.011);

  src.connect(bp).connect(g).connect(ctx.destination);
  src.start(now);
}

export function playSubtleKeyPress(key: string): void {
  const prefs = useSoundStore.getState();
  if (prefs.muted || prefs.volume <= 0) return;
  const ctx = getSharedContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const isBigKey = key === " " || key === "Enter" || key === "Backspace";
  const src = ctx.createBufferSource();
  src.buffer = createWhiteNoise(ctx, isBigKey ? 0.026 : 0.018);

  const bp = ctx.createBiquadFilter();
  bp.type = "bandpass";
  const jitter = ((key.charCodeAt(0) || 65) % 9) * 55;
  bp.frequency.value = (isBigKey ? 1050 : 1650) + jitter;
  bp.Q.value = 1.4;

  const g = ctx.createGain();
  const peak = prefs.volume * (isBigKey ? 0.095 : 0.068);
  g.gain.setValueAtTime(0.0001, now);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), now + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, now + (isBigKey ? 0.024 : 0.016));

  src.connect(bp).connect(g).connect(ctx.destination);
  src.start(now);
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
  const ctx = getSharedContext();
  if (!ctx) {
    return { setVolume: () => undefined, stop: () => undefined };
  }

  const prefs = useSoundStore.getState();
  const master = ctx.createGain();
  const targetGain = (muted: boolean, vol: number) =>
    muted || vol <= 0 ? 0.0001 : vol * 0.17;
  master.gain.setValueAtTime(0.0001, ctx.currentTime);
  master.gain.setTargetAtTime(
    targetGain(prefs.muted, prefs.volume),
    ctx.currentTime,
    0.35
  );
  master.connect(ctx.destination);

  let stopped = false;
  const stoppableNodes: AudioScheduledSourceNode[] = [];
  let hddTimer: number | null = null;

  const scheduleAmbientHdd = () => {
    if (stopped) return;
    const delayMs = 3500 + Math.random() * 6500;
    hddTimer = window.setTimeout(() => {
      if (stopped) return;
      const curPrefs = useSoundStore.getState();
      if (!curPrefs.muted && curPrefs.volume > 0) {
        const ticks = 1 + Math.floor(Math.random() * 4);
        for (let i = 0; i < ticks; i += 1) {
          const offset = i * (0.045 + Math.random() * 0.07);
          const t = ctx.currentTime + offset;
          const s = ctx.createBufferSource();
          s.buffer = createWhiteNoise(ctx, 0.012);
          const bp = ctx.createBiquadFilter();
          bp.type = "bandpass";
          bp.frequency.value = 1800 + Math.random() * 1400;
          bp.Q.value = 1.1;
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.0001, t);
          g.gain.exponentialRampToValueAtTime(0.11, t + 0.002);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 0.011);
          s.connect(bp).connect(g).connect(master);
          s.start(t);
        }
      }
      scheduleAmbientHdd();
    }, delayMs);
  };

  const startProceduralRoom = () => {
    if (stopped) return;
    const now = ctx.currentTime;

    // Cooler / fluxo de ar grave do gabinete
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

    // Sopro medio suave da ventoinha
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

    // Ressonancia sutil de 120Hz da fonte ATX / motor 7200 RPM
    const hum = ctx.createOscillator();
    hum.type = "sine";
    hum.frequency.value = 120;
    const humGain = ctx.createGain();
    humGain.gain.value = 0.026;
    hum.connect(humGain).connect(master);
    hum.start(now);
    stoppableNodes.push(hum);

    scheduleAmbientHdd();
  };

  void loadFirstAvailable("ambient", AMBIENT_CANDIDATES, ctx).then((buf) => {
    if (stopped) return;
    if (buf) {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(master);
      src.start();
      stoppableNodes.push(src);
    } else {
      startProceduralRoom();
    }
  });

  return {
    setVolume: (muted, volume) => {
      if (stopped) return;
      master.gain.setTargetAtTime(
        targetGain(muted, volume),
        ctx.currentTime,
        0.06
      );
    },
    stop: () => {
      if (stopped) return;
      stopped = true;
      if (hddTimer !== null) window.clearTimeout(hddTimer);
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
}
