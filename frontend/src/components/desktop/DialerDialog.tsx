import { useEffect, useRef, useState } from "react";
import { useConnectionStore } from "../../stores/useConnectionStore";
import { useSessionStore } from "../../stores/useSessionStore";
import { useSoundStore } from "../../stores/useSoundStore";
import {
  playModemHandshake,
  preloadModemSound,
  type ModemSoundHandle,
} from "../../utils/modemSound";
import "./DialerDialog.css";

const DIAL_DURATION_MS = 20000;

interface DialStep {
  atMs: number;
  value: number;
}

interface ActiveDialSession {
  startedAt: number;
  schedule: DialStep[];
  maxProgress: number;
}

let activeDialSession: ActiveDialSession | null = null;

/**
 * Gera uma curva aleatoria, organica e estritamente crescente (0% -> 100% sem nunca
 * voltar para tras nem cair para 0) ao longo dos 20s da discagem.
 * Cada tentativa de conexao tem pausas, micro-avancos e rajadas em pontos diferentes.
 */
function createRandomDialSchedule(durationMs: number): DialStep[] {
  const rawPoints: { atMs: number; weight: number }[] = [];
  let t = 140 + Math.random() * 320;
  let macroBias = 0.45 + Math.random() * 1.65;
  let stepsUntilBiasShift = 2 + Math.floor(Math.random() * 4);

  while (t < durationMs - 320) {
    stepsUntilBiasShift -= 1;
    if (stepsUntilBiasShift <= 0) {
      macroBias = 0.35 + Math.random() * 1.95;
      stepsUntilBiasShift = 2 + Math.floor(Math.random() * 5);
    }

    const roll = Math.random();
    if (roll < 0.24) {
      // Pausa irregular de negociacao/handshake (quase parado ou +1 tick minimo)
      const pauseMs = 850 + Math.random() * 1950;
      t = Math.min(durationMs - 220, t + pauseMs);
      rawPoints.push({
        atMs: t,
        weight: Math.random() < 0.45 ? 0 : 0.08 * Math.random() * macroBias,
      });
    } else if (roll < 0.72) {
      // Avanco lento e irregular
      const dt = 170 + Math.random() * 470;
      t = Math.min(durationMs - 220, t + dt);
      rawPoints.push({
        atMs: t,
        weight: (0.28 + Math.random() * 1.15) * macroBias,
      });
    } else {
      // Pequena rajada rapida dividida em sub-ticks para nao parecer marcada
      const burstCount = 2 + Math.floor(Math.random() * 4);
      for (let i = 0; i < burstCount && t < durationMs - 220; i += 1) {
        const dt = 75 + Math.random() * 145;
        t = Math.min(durationMs - 220, t + dt);
        rawPoints.push({
          atMs: t,
          weight: (0.65 + Math.random() * 1.55) * macroBias,
        });
      }
    }

    if (t >= durationMs - 240) break;
  }

  const finishWeight = 0.45 + Math.random() * 1.35;
  const totalWeight =
    rawPoints.reduce((acc, pt) => acc + pt.weight, 0) + finishWeight;

  const schedule: DialStep[] = [{ atMs: 0, value: 0 }];
  let cumulative = 0;
  let prevValue = 0;

  for (const pt of rawPoints) {
    cumulative += pt.weight;
    const rawPct = Math.round((cumulative / totalWeight) * 99);
    const clamped = Math.min(99, Math.max(prevValue, rawPct));
    if (clamped > prevValue) {
      schedule.push({ atMs: Math.round(pt.atMs), value: clamped });
      prevValue = clamped;
    }
  }

  schedule.push({ atMs: durationMs, value: 100 });
  return schedule;
}

function sampleDialProgress(schedule: DialStep[], elapsedMs: number): number {
  if (elapsedMs <= 0) return 0;
  let current = 0;
  for (const step of schedule) {
    if (elapsedMs >= step.atMs) {
      current = Math.max(current, step.value);
    } else {
      break;
    }
  }
  return current;
}

export function DialerDialog() {
  const currentUser = useSessionStore((state) => state.currentUser);
  const status = useConnectionStore((state) => state.status);
  const autoConnect = useConnectionStore((state) => state.autoConnect);
  const setAutoConnect = useConnectionStore((state) => state.setAutoConnect);
  const startDialing = useConnectionStore((state) => state.startDialing);
  const markConnected = useConnectionStore((state) => state.markConnected);
  const cancelDialing = useConnectionStore((state) => state.cancelDialing);
  const disconnect = useConnectionStore((state) => state.disconnect);
  const closeDialer = useConnectionStore((state) => state.closeDialer);

  const muted = useSoundStore((state) => state.muted);
  const volume = useSoundStore((state) => state.volume);

  const [progress, setProgress] = useState(() =>
    status === "connected"
      ? 100
      : status === "dialing" && activeDialSession
        ? activeDialSession.maxProgress
        : 0
  );
  const [justConnected, setJustConnected] = useState(false);
  const soundRef = useRef<ModemSoundHandle | null>(null);

  useEffect(() => {
    void preloadModemSound();
  }, []);

  useEffect(() => {
    if (status !== "dialing") {
      activeDialSession = null;
      return;
    }

    if (!activeDialSession) {
      activeDialSession = {
        startedAt: Date.now(),
        schedule: createRandomDialSchedule(DIAL_DURATION_MS),
        maxProgress: 0,
      };
    }

    const session = activeDialSession;
    const tick = () => {
      const elapsed = Date.now() - session.startedAt;
      const sampled = sampleDialProgress(session.schedule, elapsed);
      session.maxProgress = Math.max(session.maxProgress, sampled);
      setProgress(session.maxProgress);

      if (elapsed >= DIAL_DURATION_MS) {
        window.clearInterval(interval);
        session.maxProgress = 100;
        activeDialSession = null;
        setProgress(100);
        setJustConnected(true);
        markConnected();
      }
    };
    const interval = window.setInterval(tick, 70);
    tick();
    return () => window.clearInterval(interval);
  }, [status, markConnected]);

  useEffect(() => {
    if (!justConnected || status !== "connected") return;
    const timer = window.setTimeout(() => {
      setJustConnected(false);
      closeDialer();
    }, 1400);
    return () => window.clearTimeout(timer);
  }, [justConnected, status, closeDialer]);

  useEffect(() => {
    if (status !== "dialing" || muted) return;
    const currentVolume = useSoundStore.getState().volume;
    const sound = playModemHandshake(currentVolume);
    soundRef.current = sound;
    return () => {
      sound.stop();
      soundRef.current = null;
    };
  }, [status, muted]);

  useEffect(() => {
    soundRef.current?.setVolume(muted ? 0 : volume);
  }, [muted, volume]);

  if (!currentUser) return null;

  const handleConnect = () => {
    activeDialSession = null;
    setProgress(0);
    setJustConnected(false);
    startDialing();
  };

  const handleClose = () => {
    if (status === "dialing") {
      cancelDialing();
    } else {
      closeDialer();
    }
  };

  const statusLabel =
    status === "connected"
      ? "Conectado a 56.000 bps"
      : status === "dialing"
        ? progress < 22
          ? "Discando 0800-OGHEA..."
          : progress < 55
            ? "Sincronizando o modem (V.90)..."
            : progress < 82
              ? "Verificando usuário e senha..."
              : progress < 100
                ? "Registrando computador na rede..."
                : "Conexão estabelecida."
        : "Desconectado";

  const displayProgress =
    status === "connected" ? 100 : status === "dialing" ? progress : 0;

  return (
    <div className="xp-dialer-overlay">
      <div
        className="window xp-dialer-dialog"
        role="dialog"
        aria-labelledby="xp-dialer-title"
      >
        <div className="title-bar">
          <div className="title-bar-text" id="xp-dialer-title">
            Conectar a OgheaNet
          </div>
          <div className="title-bar-controls">
            <button aria-label="Close" onClick={handleClose} />
          </div>
        </div>
        <div className="window-body xp-dialer-body">
          <div className="xp-dialer-net">
            <img src="/xp/icons/earth.png" alt="" aria-hidden="true" />
            <div>
              <strong>OgheaNet</strong>
              <span>Provedor de acesso discado · 0800-OGHEA</span>
            </div>
            <div className={`xp-modem ${status}`} aria-hidden="true">
              <span
                className={`xp-modem-led power ${
                  status !== "disconnected" ? "on" : ""
                }`}
              />
              <span
                className={`xp-modem-led line ${
                  status === "connected"
                    ? "on"
                    : status === "dialing"
                      ? "blink"
                      : ""
                }`}
              />
              <span
                className={`xp-modem-led data ${
                  status === "connected"
                    ? "on"
                    : status === "dialing"
                      ? "blink fast"
                      : ""
                }`}
              />
            </div>
          </div>

          <div className="xp-dialer-status">
            <span>Status:</span>
            <strong>{statusLabel}</strong>
          </div>
          <progress max={100} value={displayProgress} />

          <div className="xp-dialer-fields">
            <div>
              <span>Usuário:</span>
              <strong>{currentUser.name}</strong>
            </div>
            <div>
              <span>Senha:</span>
              <strong>••••••••</strong>
            </div>
            <div>
              <span>Número:</span>
              <strong>0800-OGHEA</strong>
            </div>
            <div>
              <span>Provedor:</span>
              <strong>OgheaNet Comunicações Ltda.</strong>
            </div>
          </div>

          {status === "disconnected" && (
            <p className="xp-dialer-hint">
              A internet está desconectada. Conecte-se para abrir o AOL Instant
              Messenger, o Internet Explorer e o Oghea Bank.
            </p>
          )}
          {status === "connected" && (
            <p className="xp-dialer-success">
              Conexão ativa. O AOL, o Internet Explorer e o Oghea Bank estão
              liberados.
            </p>
          )}

          <div className="xp-dialer-options">
            <label className="xp-dialer-check">
              <input
                type="checkbox"
                checked={autoConnect}
                onChange={(event) => setAutoConnect(event.target.checked)}
              />
              Conectar automaticamente ao entrar
            </label>
          </div>

          <div className="xp-dialer-actions">
            {status === "connected" ? (
              <>
                <button type="button" onClick={disconnect}>
                  Desconectar
                </button>
                <button type="button" onClick={closeDialer}>
                  Fechar
                </button>
              </>
            ) : status === "dialing" ? (
              <button type="button" onClick={cancelDialing}>
                Cancelar
              </button>
            ) : (
              <>
                <button type="button" onClick={handleConnect}>
                  Conectar
                </button>
                <button type="button" onClick={closeDialer}>
                  Fechar
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
