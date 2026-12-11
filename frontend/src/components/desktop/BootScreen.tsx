import { useEffect, useRef, useState } from "react";
import { XpIcon } from "./XpIcons";
import "./BootScreen.css";

interface BootScreenProps {
  onComplete: () => void;
}

type BootPhase = "crt" | "bios" | "ogos" | "fadeout";

const CRT_MS = 1550;
const BIOS_MS = 2650;
const OGOS_MS = 4300;
const FADEOUT_MS = 420;

export function BootScreen({ onComplete }: BootScreenProps) {
  const [phase, setPhase] = useState<BootPhase>("crt");
  const [biosStep, setBiosStep] = useState(0);
  const [ramKb, setRamKb] = useState(65536);
  const finishedRef = useRef(false);

  const finish = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    onComplete();
  };

  useEffect(() => {
    const tBios = window.setTimeout(() => {
      setPhase("bios");
      setBiosStep(1);
    }, CRT_MS);

    // Contagem travada de RAM e deteccao de discos na BIOS
    const tRam1 = window.setTimeout(() => setRamKb(196608), CRT_MS + 240);
    const tRam2 = window.setTimeout(() => setRamKb(393216), CRT_MS + 480);
    const tRam3 = window.setTimeout(() => {
      setRamKb(524288);
      setBiosStep(2);
    }, CRT_MS + 760);
    const tHdd1 = window.setTimeout(() => setBiosStep(3), CRT_MS + 1350);
    const tHdd2 = window.setTimeout(() => setBiosStep(4), CRT_MS + 1850);
    const tBootLine = window.setTimeout(() => setBiosStep(5), CRT_MS + 2250);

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
      window.clearTimeout(tRam1);
      window.clearTimeout(tRam2);
      window.clearTimeout(tRam3);
      window.clearTimeout(tHdd1);
      window.clearTimeout(tHdd2);
      window.clearTimeout(tBootLine);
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
            <p>OGHEA-PC Intel(R) Pentium(R) 4 CPU 2.40GHz</p>
            <p>
              Memory Test : {ramKb}K {biosStep >= 2 ? "OK" : ""}
            </p>
            {biosStep >= 2 && (
              <p style={{ marginTop: 14 }}>
                Detecting IDE Primary Master ...{" "}
                {biosStep >= 3 ? "OGHEA-HD80G 80.0GB" : ""}
              </p>
            )}
            {biosStep >= 3 && (
              <p>
                Detecting IDE Primary Slave  ...{" "}
                {biosStep >= 4 ? "OGHEA-CDRW 52X24X52" : ""}
              </p>
            )}
            {biosStep >= 5 && (
              <p style={{ marginTop: 14 }}>
                Verifying DMI Pool Data ........{" "}
                <strong>Booting OgOS XP Professional</strong>
                <span className="ogos-bios-cursor">_</span>
              </p>
            )}
          </div>
          <div className="ogos-bios-footer">
            Press DEL to enter SETUP, ESC/SPACE to skip boot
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
    </div>
  );
}
