const MAX_MASTER_GAIN = 0.3;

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

/**
 * Synthesizes a compact 56k dial-up handshake with the Web Audio API.
 * No audio files are downloaded; volume is applied live on the master gain.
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

  const start = context.currentTime + 0.05;
  let closed = false;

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

  void context.resume().catch(() => undefined);

  const stop = () => {
    if (closed) return;
    closed = true;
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
