import { useEffect, useRef, useState } from "react";
import { useSoundStore } from "../../stores/useSoundStore";
import { playAimSound } from "../../utils/aimSounds";
import { XpIcon } from "./XpIcons";
import "./VolumeControl.css";

export function VolumeControl() {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  const muted = useSoundStore((state) => state.muted);
  const volume = useSoundStore((state) => state.volume);
  const setMuted = useSoundStore((state) => state.setMuted);
  const setVolume = useSoundStore((state) => state.setVolume);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const percent = Math.round(volume * 100);
  const description = muted ? "Som desativado" : `Volume em ${percent}%`;

  return (
    <div className="xp-volume-control" ref={rootRef}>
      <button
        type="button"
        className={`xp-tray-button xp-tray-sound xp-volume-button ${
          muted ? "muted" : ""
        }`}
        title={`${description} (clique para ajustar)`}
        aria-label="Controle de volume"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        <XpIcon name="sound-tray" size={15} />
      </button>

      {open && (
        <div
          className="window xp-volume-popover"
          role="dialog"
          aria-label="Controle de volume"
        >
          <div className="title-bar">
            <div className="title-bar-text">Volume</div>
            <div className="title-bar-controls">
              <button aria-label="Close" onClick={() => setOpen(false)} />
            </div>
          </div>
          <div className="window-body xp-volume-body">
            <div className="xp-volume-readout">
              <XpIcon name="sound-tray" size={18} />
              <span>{muted ? "Mudo" : `${percent}%`}</span>
            </div>
            <input
              type="range"
              min="0"
              max="100"
              step="1"
              value={percent}
              aria-label="Volume geral"
              className="xp-volume-slider"
              onChange={(event) => {
                setVolume(Number(event.target.value) / 100);
                if (muted && Number(event.target.value) > 0) setMuted(false);
              }}
            />
            <label className="xp-volume-mute">
              <input
                type="checkbox"
                checked={muted}
                onChange={(event) => setMuted(event.target.checked)}
              />
              Mudo
            </label>
            <div className="xp-volume-footer">
              <span>Sons do modem e do AIM</span>
              <button type="button" onClick={() => playAimSound("message")}>
                Testar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
