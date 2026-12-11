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

const DIAL_DURATION_MS = 15000;

/**
 * Curva nao-linear de discagem (15s):
 * - 0.0s a 2.2s: sobe de 0% ate 30%
 * - 2.2s a 5.7s: fica presa em 30%
 * - 5.7s a 6.45s: dispara rapido de 30% para 70%
 * - 6.45s a 13.8s: fica um tempao presa em 70% (handshake do modem)
 * - 13.8s a 15.0s: fecha de 70% ate 100%
 */
function computeDialProgress(elapsedMs: number): number {
  if (elapsedMs <= 0) return 0;
  if (elapsedMs < 2200) {
    return Math.round((elapsedMs / 2200) * 30);
  }
  if (elapsedMs < 5700) {
    return 30;
  }
  if (elapsedMs < 6450) {
    const t = (elapsedMs - 5700) / (6450 - 5700);
    return Math.round(30 + t * 40);
  }
  if (elapsedMs < 13800) {
    return 70;
  }
  if (elapsedMs < DIAL_DURATION_MS) {
    const t = (elapsedMs - 13800) / (DIAL_DURATION_MS - 13800);
    return Math.min(99, Math.round(70 + t * 30));
  }
  return 100;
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

  const [progress, setProgress] = useState(0);
  const [justConnected, setJustConnected] = useState(false);
  const soundRef = useRef<ModemSoundHandle | null>(null);

  useEffect(() => {
    void preloadModemSound();
  }, []);

  useEffect(() => {
    if (status !== "dialing") return;
    const startedAt = Date.now();
    const tick = () => {
      const elapsed = Date.now() - startedAt;
      const nextProgress = computeDialProgress(elapsed);
      setProgress(nextProgress);
      if (elapsed >= DIAL_DURATION_MS) {
        window.clearInterval(interval);
        setProgress(100);
        setJustConnected(true);
        markConnected();
      }
    };
    const interval = window.setInterval(tick, 80);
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
        ? progress < 30
          ? "Discando 0800-OGHEA..."
          : progress < 70
            ? "Verificando usuário e senha..."
            : progress < 85
              ? "Sincronizando o modem (V.90)..."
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
