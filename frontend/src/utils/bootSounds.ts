import { useSoundStore } from "../stores/useSoundStore";

/**
 * Sons sintetizados da inicializacao do PC (sem arquivos): zumbido da fonte/
 * ventoinha, "thump" + degauss do monitor CRT, beep do POST e cliques do HD.
 * Respeita o volume/mudo global da bandeja.
 */
export interface BootAudio {
  context: AudioContext;
  master: GainNode;
  close: () => void;
}

const MAX_GAIN = 0.32;

export function createBootAudio(): BootAudio | null {
  if (typeof window === "undefined") return null;
  const AudioContextClass = window.AudioContext;
  if (!AudioContextClass) return null;
  const prefs = useSoundStore.getState();
  if (prefs.muted || prefs.volume <= 0) return null;

  const context = new AudioContextClass();
  const master = context.createGain();
  master.gain.value = prefs.volume * MAX_GAIN;
  master.connect(context.destination);
  void context.resume().catch(() => undefined);

  let closed = false;
  return {
    context,
    master,
    close: () => {
      if (closed) return;
      closed = true;
      void context.close().catch(() => undefined);
    },
  };
}

function whiteNoise(context: AudioContext, seconds: number): AudioBuffer {
  const length = Math.max(1, Math.floor(context.sampleRate * seconds));
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
  return buffer;
}

function brownNoise(context: AudioContext, seconds: number): AudioBuffer {
  const length = Math.max(1, Math.floor(context.sampleRate * seconds));
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < length; i += 1) {
    last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
    data[i] = last * 3.5;
  }
  return buffer;
}

function envelope(
  gain: GainNode,
  start: number,
  peak: number,
  attack: number,
  end: number
) {
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(peak, start + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, end);
}

/** Zumbido continuo da fonte e da ventoinha. Retorna a funcao para parar. */
export function startFanHum({ context, master }: BootAudio): () => void {
  const now = context.currentTime;
  const source = context.createBufferSource();
  source.buffer = brownNoise(context, 2);
  source.loop = true;
  const lowpass = context.createBiquadFilter();
  lowpass.type = "lowpass";
  lowpass.frequency.value = 280;
  const gain = context.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.14, now + 1.4);
  source.connect(lowpass).connect(gain).connect(master);
  source.start(now);

  const hum = context.createOscillator();
  hum.type = "sine";
  hum.frequency.value = 120;
  const humGain = context.createGain();
  humGain.gain.setValueAtTime(0.0001, now);
  humGain.gain.exponentialRampToValueAtTime(0.018, now + 1.4);
  hum.connect(humGain).connect(master);
  hum.start(now);

  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    const t = context.currentTime;
    for (const g of [gain, humGain]) {
      g.gain.cancelScheduledValues(t);
      g.gain.setTargetAtTime(0.0001, t, 0.18);
    }
    window.setTimeout(() => {
      try {
        source.stop();
        hum.stop();
      } catch {
        // contexto ja fechado
      }
    }, 900);
  };
}

/** "Thump" do tubo ligando seguido do zumbido do degauss. */
export function playDegauss({ context, master }: BootAudio, delay = 0) {
  const t = context.currentTime + delay;

  const thump = context.createOscillator();
  thump.type = "sine";
  thump.frequency.setValueAtTime(95, t);
  thump.frequency.exponentialRampToValueAtTime(38, t + 0.28);
  const thumpGain = context.createGain();
  envelope(thumpGain, t, 0.9, 0.01, t + 0.32);
  thump.connect(thumpGain).connect(master);
  thump.start(t);
  thump.stop(t + 0.36);

  const buzz = context.createOscillator();
  buzz.type = "sawtooth";
  buzz.frequency.setValueAtTime(60, t);
  const lowpass = context.createBiquadFilter();
  lowpass.type = "lowpass";
  lowpass.frequency.setValueAtTime(750, t);
  lowpass.frequency.exponentialRampToValueAtTime(140, t + 1.2);
  const buzzGain = context.createGain();
  envelope(buzzGain, t + 0.02, 0.32, 0.04, t + 1.2);
  buzz.connect(lowpass).connect(buzzGain).connect(master);
  buzz.start(t);
  buzz.stop(t + 1.25);
}

/** Beep curto do POST ("tudo certo") do alto-falante do gabinete. */
export function playPostBeep({ context, master }: BootAudio) {
  const t = context.currentTime + 0.02;
  const osc = context.createOscillator();
  osc.type = "square";
  osc.frequency.value = 988;
  const lowpass = context.createBiquadFilter();
  lowpass.type = "lowpass";
  lowpass.frequency.value = 2600;
  const gain = context.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(0.2, t + 0.006);
  gain.gain.setValueAtTime(0.2, t + 0.17);
  gain.gain.linearRampToValueAtTime(0.0001, t + 0.19);
  osc.connect(lowpass).connect(gain).connect(master);
  osc.start(t);
  osc.stop(t + 0.2);
}

/** Um clique de cabeca de leitura do HD. */
export function playHddClick({ context, master }: BootAudio) {
  const t = context.currentTime;
  const length = 0.006 + Math.random() * 0.012;
  const source = context.createBufferSource();
  source.buffer = whiteNoise(context, length + 0.01);
  const bandpass = context.createBiquadFilter();
  bandpass.type = "bandpass";
  bandpass.frequency.value = 1700 + Math.random() * 1900;
  bandpass.Q.value = 0.9;
  const gain = context.createGain();
  envelope(gain, t, 0.16 + Math.random() * 0.16, 0.001, t + length);
  source.connect(bandpass).connect(gain).connect(master);
  source.start(t);

  if (Math.random() < 0.4) {
    const thunk = context.createOscillator();
    thunk.type = "sine";
    thunk.frequency.value = 130 + Math.random() * 40;
    const thunkGain = context.createGain();
    envelope(thunkGain, t, 0.12, 0.002, t + 0.03);
    thunk.connect(thunkGain).connect(master);
    thunk.start(t);
    thunk.stop(t + 0.04);
  }
}
