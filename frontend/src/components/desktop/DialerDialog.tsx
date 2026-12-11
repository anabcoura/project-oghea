import { useEffect, useRef, useState } from "react";
import { useConnectionStore } from "../../stores/useConnectionStore";
import { useSessionStore } from "../../stores/useSessionStore";
import { useSoundStore } from "../../stores/useSoundStore";
import {
  playModemHandshake,
  type ModemSoundHandle,
} from "../../utils/modemSound";
import "./DialerDialog.css";

const DIAL_DURATION_MS = 4800;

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
  const setMuted = useSoundStore((state) => state.setMuted);
  const setVolume = useSoundStore((state) => state.setVolume);

  const [progress, setProgress] = useState(0);
  const [justConnected, setJustConnected] = useState(false);
  const soundRef = useRef<ModemSoundHandle | null>(null);

  useEffect(() => {
    if (status !== "dialing") return;
    const startedAt = Date.now();
    const interval = window.setInterval(() => {
      const elapsed = Date.now() - startedAt;
      const nextProgress = Math.min(
        100,
        Math.round((elapsed / DIAL_DURATION_MS) * 100)
      );
      setProgress(nextProgress);
      if (nextProgress >= 100) {
        window.clearInterval(interval);
        setJustConnected(true);
        markConnected();
      }
    }, 120);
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
        ? progress < 25
          ? "Discando 0800-OGHEA..."
          : progress < 50
            ? "Verificando usuário e senha..."
            : progress < 75
              ? "Sincronizando o modem..."
              : progress < 100
                ? "Negociando o protocolo..."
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
            <div className="xp-dialer-sound">
              <label className="xp-dialer-check">
                <input
                  type="checkbox"
                  checked={!muted}
                  onChange={(event) => setMuted(!event.target.checked)}
                />
                Sons do modem e do AIM
              </label>
              <input
                type="range"
                min="0"
                max="100"
                step="1"
                value={Math.round(volume * 100)}
                aria-label="Volume geral"
                disabled={muted}
                onChange={(event) =>
                  setVolume(Number(event.target.value) / 100)
                }
              />
              <span>{Math.round(volume * 100)}%</span>
            </div>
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
