import { useEffect, useRef } from "react";
import { useSoundStore } from "../../stores/useSoundStore";
import {
  type PcAmbienceHandle,
  playMechanicalHddBurst,
  playSubtleKeyPress,
  playSubtleKeyRelease,
  playSubtleMouseClick,
  startMechanicalHddActivity,
  startPcAmbience,
} from "../../utils/pcSoundscape";

interface PcSoundscapeProps {
  active: boolean;
  /** Ativa cliques de mouse e teclado de membrana (desativado durante a BIOS/boot). */
  foleyEnabled?: boolean;
  /** Ativa o som ocasional da agulha do HD mecanico trabalhando durante o uso do OS. */
  hddAmbientEnabled?: boolean;
}

/**
 * Mantem o som ambiente continuo de computador antigo ligado (estilo Emily is Away),
 * atividade ocasional da agulha do HD mecanico e cliques sutis de mouse e teclado
 * de membrana quando o sistema operacional ja carregou.
 */
export function PcSoundscape({
  active,
  foleyEnabled = true,
  hddAmbientEnabled = true,
}: PcSoundscapeProps) {
  const muted = useSoundStore((state) => state.muted);
  const volume = useSoundStore((state) => state.volume);
  const ambienceRef = useRef<PcAmbienceHandle | null>(null);

  useEffect(() => {
    if (!active) {
      ambienceRef.current?.stop();
      ambienceRef.current = null;
      return;
    }

    const handle = startPcAmbience();
    ambienceRef.current = handle;

    return () => {
      handle.stop();
      ambienceRef.current = null;
    };
  }, [active]);

  useEffect(() => {
    if (!active || !foleyEnabled) return;

    let lastReactiveHddAt = 0;
    const onMouseDown = () => {
      playSubtleMouseClick(false);
      const now = Date.now();
      if (now - lastReactiveHddAt > 4500 && Math.random() < 0.28) {
        lastReactiveHddAt = now;
        window.setTimeout(() => {
          playMechanicalHddBurst(Math.random() < 0.6 ? "short" : "chatter");
        }, 55 + Math.random() * 85);
      }
    };
    const onMouseUp = () => playSubtleMouseClick(true);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      playSubtleKeyPress(e.key);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      playSubtleKeyRelease(e.key);
    };

    window.addEventListener("mousedown", onMouseDown, true);
    window.addEventListener("mouseup", onMouseUp, true);
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);

    return () => {
      window.removeEventListener("mousedown", onMouseDown, true);
      window.removeEventListener("mouseup", onMouseUp, true);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
    };
  }, [active, foleyEnabled]);

  useEffect(() => {
    if (!active || !hddAmbientEnabled) return;
    return startMechanicalHddActivity();
  }, [active, hddAmbientEnabled]);

  useEffect(() => {
    ambienceRef.current?.setVolume(muted, volume);
  }, [muted, volume]);

  return null;
}
