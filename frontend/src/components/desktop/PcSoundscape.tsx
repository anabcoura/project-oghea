import { useEffect, useRef } from "react";
import { useSoundStore } from "../../stores/useSoundStore";
import {
  type PcAmbienceHandle,
  playSubtleKeyPress,
  playSubtleMouseClick,
  startPcAmbience,
} from "../../utils/pcSoundscape";

interface PcSoundscapeProps {
  active: boolean;
}

/**
 * Mantem o som ambiente continuo de computador antigo ligado (estilo Emily is Away)
 * + cliques sutis de mouse e teclado enquanto o PC esta ligado.
 */
export function PcSoundscape({ active }: PcSoundscapeProps) {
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

    const onMouseDown = () => playSubtleMouseClick(false);
    const onMouseUp = () => playSubtleMouseClick(true);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      playSubtleKeyPress(e.key);
    };

    window.addEventListener("mousedown", onMouseDown, true);
    window.addEventListener("mouseup", onMouseUp, true);
    window.addEventListener("keydown", onKeyDown, true);

    return () => {
      window.removeEventListener("mousedown", onMouseDown, true);
      window.removeEventListener("mouseup", onMouseUp, true);
      window.removeEventListener("keydown", onKeyDown, true);
      handle.stop();
      ambienceRef.current = null;
    };
  }, [active]);

  useEffect(() => {
    ambienceRef.current?.setVolume(muted, volume);
  }, [muted, volume]);

  return null;
}
