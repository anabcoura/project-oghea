import { useEffect, useRef } from "react";
import { useSoundStore } from "../../stores/useSoundStore";
import {
  type PcAmbienceHandle,
  playSubtleKeyPress,
  playSubtleKeyRelease,
  playSubtleMouseClick,
  startMechanicalHddActivity,
  startPcAmbience,
} from "../../utils/pcSoundscape";

interface PcSoundscapeProps {
  active: boolean;
  /** Ativa cliques de mouse e teclado (desativado durante a BIOS/boot). */
  foleyEnabled?: boolean;
  /** Ativa o murmúrio discreto ocasional do HD durante o uso do OS. */
  hddAmbientEnabled?: boolean;
}

/**
 * Mantem o som ambiente continuo de computador antigo ligado (estilo Emily is Away),
 * atividade discreta ocasional do HD e som de teclado/mouse quando o OS ja carregou.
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

    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0 && e.button !== 2) return;
      playSubtleMouseClick();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      playSubtleKeyPress(e.key);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      playSubtleKeyRelease(e.key);
    };

    window.addEventListener("mousedown", onMouseDown, true);
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);

    return () => {
      window.removeEventListener("mousedown", onMouseDown, true);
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
