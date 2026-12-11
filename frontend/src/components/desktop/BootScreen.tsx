import { useEffect, useRef, useState } from "react";
import { XpIcon } from "./XpIcons";
import "./BootScreen.css";

interface BootScreenProps {
  onComplete: () => void;
}

type BootPhase = "crt" | "bios" | "ogos" | "fadeout";

const CRT_MS = 1050;
const BIOS_MS = 950;
const OGOS_MS = 2700;
const FADEOUT_MS = 320;

export function BootScreen({ onComplete }: BootScreenProps) {
  const [phase, setPhase] = useState<BootPhase>("crt");
  const finishedRef = useRef(false);

  const finish = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    onComplete();
  };

  useEffect(() => {
    const tBios = window.setTimeout(() => setPhase("bios"), CRT_MS);
    const tOgos = window.setTimeout(() => setPhase("ogos"), CRT_MS + BIOS_MS);
    const tFade = window.setTimeout(
      () => setPhase("fadeout"),
      CRT_MS + BIOS_MS + OGOS_MS
    );
    const tDone = window.setTimeout(
      finish,
      CRT_MS + BIOS_MS + OGOS_MS + FADEOUT_MS
    );

    const handleSkip = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.key === " " || e.key === "Enter") {
        e.preventDefault();
        finish();
      }
    };
    window.addEventListener("keydown", handleSkip);

    return () => {
      window.clearTimeout(tBios);
      window.clearTimeout(tOgos);
      window.clearTimeout(tFade);
      window.clearTimeout(tDone);
      window.removeEventListener("keydown", handleSkip);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      className={`ogos-boot-screen ${phase === "fadeout" ? "fadeout" : ""}`}
      onClick={finish}
      role="status"
      aria-label="Inicializando OgOS XP"
    >
      {phase === "crt" && (
        <div className="ogos-crt-stage" aria-hidden="true">
          <div className="ogos-crt-beam" />
        </div>
      )}

      {phase === "bios" && (
        <div className="ogos-bios-stage">
          <div className="ogos-bios-header">
            <span>OgheaBIOS (C) 2001-2004 Oghea Systems Inc.</span>
            <span>REV 2.04</span>
          </div>
          <div className="ogos-bios-body">
            <p>OGHEA-PC Pentium(R) 4 CPU 2.80GHz</p>
            <p>Memory Test : 524288K OK</p>
            <p style={{ marginTop: 12 }}>
              Detecting Primary Master ... OGHEA-HD 80GB
            </p>
            <p>Detecting Primary Slave  ... OGHEA-CDRW 52X</p>
            <p style={{ marginTop: 12 }}>
              Booting from Hard Disk: <strong>OgOS XP Professional</strong>...
            </p>
          </div>
          <div className="ogos-bios-footer">
            Press DEL to enter SETUP, ESC to skip boot
          </div>
        </div>
      )}

      {(phase === "ogos" || phase === "fadeout") && (
        <div className="ogos-xp-stage">
          <div className="ogos-xp-center">
            <div className="ogos-xp-brand">
              <div className="ogos-xp-flag">
                <XpIcon name="xp-flag" size={76} />
              </div>
              <div className="ogos-xp-wordmark">
                <span className="ogos-xp-vendor">Oghea</span>
                <div className="ogos-xp-title">
                  <span className="ogos-xp-name">OgOS</span>
                  <sup className="ogos-xp-sup">XP</sup>
                </div>
                <span className="ogos-xp-edition">Professional</span>
              </div>
            </div>

            <div className="ogos-xp-progress-track" aria-hidden="true">
              <div className="ogos-xp-progress-blocks">
                <span className="ogos-xp-block" />
                <span className="ogos-xp-block" />
                <span className="ogos-xp-block" />
              </div>
            </div>
          </div>

          <div className="ogos-xp-footer">
            <span>Copyright © 2001-2004 Oghea Systems</span>
            <span className="ogos-xp-skip-hint">
              Clique ou pressione Espaço/Esc para pular
            </span>
          </div>
        </div>
      )}

      <div className="ogos-crt-scanlines" aria-hidden="true" />
    </div>
  );
}
