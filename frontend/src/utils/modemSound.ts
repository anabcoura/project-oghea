const MAX_MASTER_GAIN = 0.3;

const MODEM_SOUND_CANDIDATES = [
  "/sounds/dialup.wav",
  "/sounds/dialup.mp3",
  "/sounds/dialup.ogg",
  "/sounds/modem.wav",
  "/sounds/modem.mp3",
  "/sounds/modem.ogg",
] as const;

let cachedBuffer: AudioBuffer | null = null;
let loadingPromise: Promise<AudioBuffer | null> | null = null;

function clampVolume(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export interface ModemSoundHandle {
  stop: () => void;
  setVolume: (volume: number) => void;
}

interface ToneOptions {
  type?: OscillatorType;
  level?: number;
}

async function loadModemBuffer(
  context: AudioContext
): Promise<AudioBuffer | null> {
  if (cachedBuffer) return cachedBuffer;
  if (loadingPromise) return loadingPromise;

  loadingPromise = (async () => {
    for (const url of MODEM_SOUND_CANDIDATES) {
      try {
        const response = await fetch(url, { cache: "no-cache" });
        if (!response.ok) continue;
        const data = await response.arrayBuffer();
        const decoded = await context.decodeAudioData(data);
        cachedBuffer = decoded;
        return decoded;
      } catch {
        // Arquivo ausente ou invalido: tenta o proximo candidato.
      }
    }
    return null;
  })();

  try {
    return await loadingPromise;
  } finally {
    loadingPromise = null;
  }
}

/** Pre-carrega o audio original de internet discada em `public/sounds/`. */
export async function preloadModemSound(): Promise<void> {
  if (typeof window === "undefined" || cachedBuffer) return;
  const AudioContextClass = window.AudioContext;
  if (!AudioContextClass) return;
  const context = new AudioContextClass();
  try {
    await loadModemBuffer(context);
  } finally {
    void context.close().catch(() => undefined);
  }
}

function playSynthFallback(
  context: AudioContext,
  master: GainNode
): void {
  const start = context.currentTime + 0.05;

  const tone = (
    frequency: number,
    offset: number,
    duration: number,
    { type = "sine", level = 0.35 }: ToneOptions = {}
  ) => {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start + offset);
    gain.gain.setValueAtTime(0, start + offset);
    gain.gain.linearRampToValueAtTime(level, start + offset + 0.015);
    gain.gain.setValueAtTime(level, start + offset + duration - 0.02);
    gain.gain.linearRampToValueAtTime(0, start + offset + duration);
    oscillator.connect(gain).connect(master);
    oscillator.start(start + offset);
    oscillator.stop(start + offset + duration + 0.02);
  };

  // Tom de discagem.
  tone(350, 0, 0.7);
  tone(440, 0, 0.7);

  // DTMF dos dígitos 0-8-0-0.
  const dtmfDigits = [
    [941, 1336],
    [852, 1336],
    [941, 1336],
    [941, 1336],
  ];
  dtmfDigits.forEach(([low, high], index) => {
    const offset = 0.82 + index * 0.16;
    tone(low, offset, 0.11, { level: 0.28 });
    tone(high, offset, 0.11, { level: 0.28 });
  });

  // Ringback enquanto o provedor atende.
  for (const offset of [1.55, 2.1]) {
    tone(440, offset, 0.45, { level: 0.3 });
    tone(480, offset, 0.45, { level: 0.3 });
  }

  // Tom de resposta do modem.
  tone(2100, 2.7, 0.55, { level: 0.32 });

  // Negociação: oscillator com varredura de frequência.
  const warble = context.createOscillator();
  const warbleGain = context.createGain();
  warble.type = "square";
  warble.frequency.setValueAtTime(1100, start + 3.2);
  warble.frequency.linearRampToValueAtTime(2400, start + 3.6);
  warble.frequency.linearRampToValueAtTime(900, start + 4.0);
  warble.frequency.linearRampToValueAtTime(2200, start + 4.4);
  warbleGain.gain.setValueAtTime(0.0001, start + 3.2);
  warbleGain.gain.linearRampToValueAtTime(0.18, start + 3.25);
  warbleGain.gain.setValueAtTime(0.18, start + 4.35);
  warbleGain.gain.linearRampToValueAtTime(0.0001, start + 4.45);
  warble.connect(warbleGain).connect(master);
  warble.start(start + 3.2);
  warble.stop(start + 4.5);

  // Estática/ruído de linha com bandpass que acompanha a negociação.
  const noiseBuffer = context.createBuffer(
    1,
    Math.floor(context.sampleRate * 4.6),
    context.sampleRate
  );
  const noiseData = noiseBuffer.getChannelData(0);
  for (let i = 0; i < noiseData.length; i += 1) {
    noiseData[i] = Math.random() * 2 - 1;
  }
  const noise = context.createBufferSource();
  noise.buffer = noiseBuffer;
  const noiseFilter = context.createBiquadFilter();
  noiseFilter.type = "bandpass";
  noiseFilter.Q.value = 0.7;
  noiseFilter.frequency.setValueAtTime(1200, start + 3.1);
  noiseFilter.frequency.linearRampToValueAtTime(2400, start + 4.4);
  const noiseGain = context.createGain();
  noiseGain.gain.setValueAtTime(0.0001, start + 3.1);
  noiseGain.gain.linearRampToValueAtTime(0.12, start + 3.2);
  noiseGain.gain.setValueAtTime(0.12, start + 4.3);
  noiseGain.gain.linearRampToValueAtTime(0.0001, start + 4.45);
  noise.connect(noiseFilter).connect(noiseGain).connect(master);
  noise.start(start + 3.1);
  noise.stop(start + 4.5);

  // Confirmação final.
  tone(1200, 4.5, 0.12, { level: 0.26 });
  tone(1800, 4.65, 0.12, { level: 0.26 });
  tone(2400, 4.8, 0.16, { level: 0.22 });
}

/**
 * Reproduz o som original de internet discada (`public/sounds/dialup.*` ou
 * `modem.*`). Enquanto o arquivo nao existir, usa sintese 56k de emergencia.
 */
export function playModemHandshake(volume: number): ModemSoundHandle {
  const AudioContextClass = window.AudioContext;
  if (!AudioContextClass) {
    return { stop: () => undefined, setVolume: () => undefined };
  }

  const context = new AudioContextClass();
  const master = context.createGain();
  master.gain.value = clampVolume(volume) * MAX_MASTER_GAIN;
  master.connect(context.destination);

  let closed = false;
  let bufferSource: AudioBufferSourceNode | null = null;

  const startBuffer = (buffer: AudioBuffer) => {
    if (closed) return;
    bufferSource = context.createBufferSource();
    bufferSource.buffer = buffer;
    bufferSource.connect(master);
    bufferSource.start();
  };

  void context.resume().catch(() => undefined);

  if (cachedBuffer) {
    startBuffer(cachedBuffer);
  } else {
    void loadModemBuffer(context).then((buffer) => {
      if (closed) return;
      if (buffer) {
        startBuffer(buffer);
      } else {
        playSynthFallback(context, master);
      }
    });
  }

  const stop = () => {
    if (closed) return;
    closed = true;
    try {
      bufferSource?.stop();
    } catch {
      // Ignora se ja parou
    }
    try {
      master.gain.cancelScheduledValues(context.currentTime);
      master.gain.setTargetAtTime(0, context.currentTime, 0.02);
      window.setTimeout(() => {
        void context.close().catch(() => undefined);
      }, 120);
    } catch {
      void context.close().catch(() => undefined);
    }
  };

  return {
    stop,
    setVolume: (nextVolume) => {
      if (closed) return;
      master.gain.setTargetAtTime(
        clampVolume(nextVolume) * MAX_MASTER_GAIN,
        context.currentTime,
        0.02
      );
    },
  };
}
