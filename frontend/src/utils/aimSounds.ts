import { useSoundStore } from "../stores/useSoundStore";

export type AimSoundKind = "message" | "send" | "signOn" | "signOff" | "warning";

const MAX_GAIN = 0.32;

/**
 * Mapeamento dos cues do AIM para os arquivos originais em `frontend/public/sounds/aim/`
 * (aceita os nomes originais do AIM — imrcv, imsend, dooropen, doorslam, ring — e os
 * nomes canonicos message, send, sign_on, sign_off, warning em .wav/.mp3/.ogg).
 *
 * Enquanto nenhum arquivo for encontrado, uma sintese de emergencia toca no lugar.
 */
const SOUND_CANDIDATES: Record<AimSoundKind, readonly string[]> = {
  message: [
    "/sounds/aim/imrcv.wav",
    "/sounds/aim/message.wav",
    "/sounds/aim/message.mp3",
    "/sounds/aim/message.ogg",
    "/sounds/im.wav",
  ],
  send: [
    "/sounds/aim/imsend.wav",
    "/sounds/aim/send.wav",
    "/sounds/aim/send.mp3",
    "/sounds/aim/send.ogg",
  ],
  signOn: [
    "/sounds/aim/dooropen.wav",
    "/sounds/aim/sign_on.wav",
    "/sounds/aim/sign_on.mp3",
    "/sounds/aim/sign_on.ogg",
    "/sounds/buddyin.wav",
  ],
  signOff: [
    "/sounds/aim/doorslam.wav",
    "/sounds/aim/sign_off.wav",
    "/sounds/aim/sign_off.mp3",
    "/sounds/aim/sign_off.ogg",
    "/sounds/buddyout.wav",
  ],
  warning: [
    "/sounds/aim/ring.wav",
    "/sounds/aim/warning.wav",
    "/sounds/aim/warning.mp3",
    "/sounds/aim/warning.ogg",
  ],
};

let missingPackReported = false;

let sharedContext: AudioContext | null = null;
let sharedMaster: GainNode | null = null;

const bufferCache = new Map<AimSoundKind, AudioBuffer>();
const loading = new Map<AimSoundKind, Promise<AudioBuffer | null>>();

function getAudio() {
  const AudioContextClass = window.AudioContext;
  if (!AudioContextClass) return null;
  if (!sharedContext || sharedContext.state === "closed") {
    sharedContext = new AudioContextClass();
    sharedMaster = sharedContext.createGain();
    sharedMaster.gain.value = 0;
    sharedMaster.connect(sharedContext.destination);
    bufferCache.clear();
  }
  if (!sharedMaster) return null;
  const prefs = useSoundStore.getState();
  sharedMaster.gain.setTargetAtTime(
    prefs.muted ? 0 : prefs.volume * MAX_GAIN,
    sharedContext.currentTime,
    0.01
  );
  void sharedContext.resume().catch(() => undefined);
  return { context: sharedContext, master: sharedMaster };
}

async function loadSound(
  kind: AimSoundKind,
  context: AudioContext
): Promise<AudioBuffer | null> {
  const cached = bufferCache.get(kind);
  if (cached) return cached;

  const inFlight = loading.get(kind);
  if (inFlight) return inFlight;

  const promise = (async () => {
    try {
      for (const url of SOUND_CANDIDATES[kind]) {
        try {
          const response = await fetch(url, { cache: "no-cache" });
          if (!response.ok) continue;
          const data = await response.arrayBuffer();
          const buffer = await context.decodeAudioData(data);
          bufferCache.set(kind, buffer);
          return buffer;
        } catch {
          // Formato ausente ou invalido: tenta o proximo candidato.
        }
      }

      if (import.meta.env.DEV && !missingPackReported) {
        missingPackReported = true;
        console.info(
          "[AIM] Nem todos os sons originais estao em public/sounds/aim; eventos sem arquivo usam sintese de emergencia."
        );
      }
      return null;
    } finally {
      loading.delete(kind);
    }
  })();

  loading.set(kind, promise);
  return promise;
}

/** Baixa e decodifica os arquivos originais em segundo plano (sem tocar nada). */
export async function preloadAimSounds(): Promise<void> {
  if (typeof window === "undefined") return;
  const audio = getAudio();
  if (!audio) return;
  await Promise.all(
    (Object.keys(SOUND_CANDIDATES) as AimSoundKind[]).map((kind) =>
      loadSound(kind, audio.context)
    )
  );
}

function playBuffer(
  context: AudioContext,
  master: GainNode,
  buffer: AudioBuffer
) {
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.connect(master);
  source.start();
}

function tone(
  context: AudioContext,
  master: GainNode,
  options: {
    frequency: number;
    endFrequency?: number;
    offset: number;
    duration: number;
    level: number;
    type?: OscillatorType;
  }
) {
  const start = context.currentTime;
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = options.type ?? "sine";
  oscillator.frequency.setValueAtTime(options.frequency, start + options.offset);
  if (options.endFrequency) {
    oscillator.frequency.exponentialRampToValueAtTime(
      options.endFrequency,
      start + options.offset + options.duration
    );
  }
  gain.gain.setValueAtTime(0.0001, start + options.offset);
  gain.gain.exponentialRampToValueAtTime(
    options.level,
    start + options.offset + 0.012
  );
  gain.gain.exponentialRampToValueAtTime(
    0.0001,
    start + options.offset + options.duration
  );
  oscillator.connect(gain).connect(master);
  oscillator.start(start + options.offset);
  oscillator.stop(start + options.offset + options.duration + 0.02);
}

function noise(
  context: AudioContext,
  master: GainNode,
  options: {
    offset: number;
    duration: number;
    level: number;
    fromFrequency: number;
    toFrequency: number;
    q?: number;
  }
) {
  const start = context.currentTime;
  const buffer = context.createBuffer(
    1,
    Math.max(1, Math.floor(context.sampleRate * options.duration)),
    context.sampleRate
  );
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  const source = context.createBufferSource();
  source.buffer = buffer;
  const filter = context.createBiquadFilter();
  filter.type = "bandpass";
  filter.Q.value = options.q ?? 1.1;
  filter.frequency.setValueAtTime(options.fromFrequency, start + options.offset);
  filter.frequency.exponentialRampToValueAtTime(
    options.toFrequency,
    start + options.offset + options.duration
  );
  const gain = context.createGain();
  gain.gain.setValueAtTime(0.0001, start + options.offset);
  gain.gain.exponentialRampToValueAtTime(
    options.level,
    start + options.offset + 0.012
  );
  gain.gain.exponentialRampToValueAtTime(
    0.0001,
    start + options.offset + options.duration
  );
  source.connect(filter).connect(gain).connect(master);
  source.start(start + options.offset);
  source.stop(start + options.offset + options.duration + 0.02);
}

/** Aproximacao sintetizada: usada so se o WAV ainda nao chegou ou falhou. */
function playSynthCue(
  context: AudioContext,
  master: GainNode,
  kind: AimSoundKind
) {
  switch (kind) {
    case "message":
      // Bloop duplo ascendente, o "novo instant message".
      tone(context, master, {
        frequency: 880,
        endFrequency: 1245,
        offset: 0,
        duration: 0.13,
        level: 0.55,
        type: "sine",
      });
      tone(context, master, {
        frequency: 1245,
        endFrequency: 1660,
        offset: 0.11,
        duration: 0.17,
        level: 0.42,
        type: "sine",
      });
      break;

    case "send":
      // Swoosh curto de mensagem enviada.
      noise(context, master, {
        offset: 0,
        duration: 0.16,
        level: 0.5,
        fromFrequency: 600,
        toFrequency: 2600,
      });
      tone(context, master, {
        frequency: 740,
        endFrequency: 1180,
        offset: 0,
        duration: 0.1,
        level: 0.28,
        type: "triangle",
      });
      break;

    case "signOn":
      // Dobradica abrindo + sininho de contato online.
      noise(context, master, {
        offset: 0,
        duration: 0.28,
        level: 0.4,
        fromFrequency: 380,
        toFrequency: 1500,
        q: 2.4,
      });
      tone(context, master, {
        frequency: 1046,
        offset: 0.24,
        duration: 0.22,
        level: 0.42,
        type: "sine",
      });
      tone(context, master, {
        frequency: 1568,
        offset: 0.36,
        duration: 0.26,
        level: 0.36,
        type: "sine",
      });
      break;

    case "signOff":
      // Dobradica fechando com um baque grave.
      noise(context, master, {
        offset: 0,
        duration: 0.26,
        level: 0.4,
        fromFrequency: 1200,
        toFrequency: 320,
        q: 2.2,
      });
      tone(context, master, {
        frequency: 330,
        endFrequency: 150,
        offset: 0.06,
        duration: 0.26,
        level: 0.38,
        type: "triangle",
      });
      break;

    case "warning":
      // Alarme de Warn do AIM.
      [0, 0.17, 0.34].forEach((offset, index) => {
        tone(context, master, {
          frequency: index === 1 ? 660 : 880,
          offset,
          duration: 0.12,
          level: 0.48,
          type: "square",
        });
      });
      break;
  }
}

/**
 * Toca um dos cues do AIM. Preferencias sao lidas na hora, entao volume/mudo
 * valem imediatamente. O WAV e usado quando ja esta em cache; na primeira vez
 * o som sintetizado entra na hora enquanto o arquivo carrega em segundo plano.
 */
export function playAimSound(kind: AimSoundKind) {
  const prefs = useSoundStore.getState();
  if (prefs.muted || prefs.volume <= 0) return;
  if (typeof window === "undefined") return;

  const audio = getAudio();
  if (!audio) return;
  const { context, master } = audio;

  const buffered = bufferCache.get(kind);
  if (buffered) {
    playBuffer(context, master, buffered);
    return;
  }

  // Aquece o cache para as proximas reproducoes.
  void loadSound(kind, context);
  playSynthCue(context, master, kind);
}
