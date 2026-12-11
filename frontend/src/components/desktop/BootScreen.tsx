import { useEffect, useRef, useState } from "react";
import {
  createBootAudio,
  playDegauss,
  playHddClick,
  playPostBeep,
  startFanHum,
} from "../../utils/bootSounds";
import { CrtOverlay } from "./CrtOverlay";
import "./BootScreen.css";

interface BootScreenProps {
  onComplete: () => void;
}

type BootPhase = "power" | "warmup" | "bios" | "blank" | "ogos" | "fadeout";

const WARMUP_MS = 1600;
const BIOS_MS = 6100;
const BLANK_MS = 900;
const OGOS_MS = 5400;
const FADE_MS = 750;

const MEMORY_TARGET_KB = 524288;
const MEMORY_STEP_KB = 8192;
const MEMORY_TICK_MS = 28;

interface BiosLine {
  at: number;
  text: string;
  kind?: "memory" | "white";
}

/** Roteiro do POST: cada linha aparece de uma vez, com pausas irregulares. */
const BIOS_SCRIPT: BiosLine[] = [
  { at: 350, text: "OGH-845PE ACPI BIOS Rev 1.07", kind: "white" },
  { at: 500, text: "" },
  { at: 750, text: "Main Processor : Intel(R) Pentium(R) 4 CPU 2.40GHz (133x18.0)" },
  { at: 1000, text: "Memory Testing : ", kind: "memory" },
  { at: 3050, text: "" },
  { at: 3150, text: "CPU Brand Name : Intel(R) Pentium(R) 4 CPU 2.40GHz" },
  { at: 3300, text: "CPU Clock      : 2400MHz" },
  { at: 3450, text: "" },
  { at: 3550, text: "IDE Channel 0 Master : OGHEA-HD80G 80GB  Ultra DMA Mode-5" },
  { at: 4050, text: "IDE Channel 0 Slave  : None" },
  { at: 4450, text: "IDE Channel 1 Master : OGHEA CD-RW 52X24X52" },
  { at: 4800, text: "IDE Channel 1 Slave  : None" },
  { at: 4950, text: "" },
  { at: 5100, text: "Verifying DMI Pool Data ........" },
  { at: 5650, text: "Boot from Hard Disk ..." },
];

function OgosFlag() {
  return (
    <svg
      className="ogos-xp-flag"
      viewBox="-4 8 96 76"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="ogos-flag-red" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ff7a45" />
          <stop offset="100%" stopColor="#e2380f" />
        </linearGradient>
        <linearGradient id="ogos-flag-green" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#a6dc2e" />
          <stop offset="100%" stopColor="#5f9c00" />
        </linearGradient>
        <linearGradient id="ogos-flag-blue" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#4cc0ff" />
          <stop offset="100%" stopColor="#0074cc" />
        </linearGradient>
        <linearGradient id="ogos-flag-yellow" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffd94d" />
          <stop offset="100%" stopColor="#f0a000" />
        </linearGradient>
      </defs>
      <path d="M6 20 C18 12 32 12 44 18 L40 44 C28 38 14 38 2 46 Z" fill="url(#ogos-flag-red)" />
      <path d="M48 20 C60 26 74 26 88 18 L84 44 C70 52 56 52 44 46 Z" fill="url(#ogos-flag-green)" />
      <path d="M2 50 C14 42 28 42 40 48 L36 74 C24 68 10 68 -2 76 Z" fill="url(#ogos-flag-blue)" />
      <path d="M44 50 C56 56 70 56 84 48 L80 74 C66 82 52 82 40 76 Z" fill="url(#ogos-flag-yellow)" />
    </svg>
  );
}

export function BootScreen({ onComplete }: BootScreenProps) {
  const [phase, setPhase] = useState<BootPhase>("power");
  const [visibleLines, setVisibleLines] = useState(0);
  const [ramKb, setRamKb] = useState(0);
  const onCompleteRef = useRef(onComplete);
  const skipRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  const booting = phase !== "power";

  useEffect(() => {
    if (!booting) return;

    const timers: number[] = [];
    const intervals: number[] = [];
    let finished = false;
    const audio = createBootAudio();
    const stopFan = audio ? startFanHum(audio) : null;
    if (audio) playDegauss(audio, 0.45);

    const later = (ms: number, fn: () => void) => {
      timers.push(window.setTimeout(fn, ms));
    };

    // Rajadas irregulares de leitura do HD.
    const chatter = (from: number, to: number) => {
      if (!audio) return;
      let t = from;
      while (t < to) {
        later(t, () => playHddClick(audio));
        t += 45 + Math.random() * (Math.random() < 0.25 ? 420 : 110);
      }
    };

    const teardown = () => {
      timers.forEach((id) => window.clearTimeout(id));
      intervals.forEach((id) => window.clearInterval(id));
      window.removeEventListener("keydown", handleKey);
      stopFan?.();
      if (audio) window.setTimeout(() => audio.close(), 1000);
    };

    function done() {
      if (finished) return;
      finished = true;
      teardown();
      onCompleteRef.current();
    }

    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        done();
      }
    }

    const biosStart = WARMUP_MS;
    later(biosStart, () => {
      setPhase("bios");
      if (audio) playPostBeep(audio);
    });

    BIOS_SCRIPT.forEach((line, index) => {
      later(biosStart + line.at, () => {
        setVisibleLines(index + 1);
        if (line.kind !== "memory") return;
        let kb = 0;
        const id = window.setInterval(() => {
          kb = Math.min(MEMORY_TARGET_KB, kb + MEMORY_STEP_KB);
          setRamKb(kb);
          if (kb >= MEMORY_TARGET_KB) window.clearInterval(id);
        }, MEMORY_TICK_MS);
        intervals.push(id);
      });
    });
    chatter(biosStart + 3550, biosStart + 5000);
    chatter(biosStart + 5650, biosStart + BIOS_MS);

    const blankStart = biosStart + BIOS_MS;
    later(blankStart, () => setPhase("blank"));

    const ogosStart = blankStart + BLANK_MS;
    later(ogosStart, () => setPhase("ogos"));
    chatter(ogosStart + 300, ogosStart + OGOS_MS - 400);

    const fadeStart = ogosStart + OGOS_MS;
    later(fadeStart, () => setPhase("fadeout"));
    later(fadeStart + FADE_MS, done);

    skipRef.current = done;
    window.addEventListener("keydown", handleKey);

    return () => {
      skipRef.current = null;
      if (finished) return;
      finished = true;
      teardown();
    };
  }, [booting]);

  return (
    <div
      className={`ogos-boot-screen ${phase === "fadeout" ? "fadeout" : ""}`}
      role="status"
      aria-label="Inicializando OgOS XP"
    >
      {phase === "power" && (
        <div className="ogos-power-stage">
          <button
            type="button"
            className="ogos-power-btn"
            autoFocus
            aria-label="Ligar o computador"
            onClick={() => setPhase("warmup")}
          >
            <svg viewBox="0 0 24 24" width="34" height="34" aria-hidden="true">
              <path
                d="M12 3v8"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                fill="none"
              />
              <path
                d="M6.3 6.8a8 8 0 1 0 11.4 0"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                fill="none"
              />
            </svg>
          </button>
          <span className="ogos-power-led" aria-hidden="true" />
          <span className="ogos-power-label">Ligar o computador</span>
          <span className="ogos-power-hint">Recomendado: som ligado</span>
        </div>
      )}

      {phase === "warmup" && (
        <div className="ogos-warmup-stage" aria-hidden="true">
          <div className="ogos-warmup-beam" />
        </div>
      )}

      {phase === "bios" && (
        <div className="ogos-bios-stage">
          <div className="ogos-bios-head">
            <div className="ogos-bios-brand">
              <span className="ogos-bios-logo">Og</span>
              <div>
                <p>Oghea Modular BIOS v6.00PG, An Energy Star Ally</p>
                <p>Copyright (C) 1984-2004, Oghea Systems, Inc.</p>
              </div>
            </div>
            <div className="ogos-bios-energy">
              OGHEA
              <br />
              ENERGY
            </div>
          </div>

          <div className="ogos-bios-lines">
            {BIOS_SCRIPT.slice(0, visibleLines).map((line, index) => (
              <p
                key={index}
                className={line.kind === "white" ? "ogos-bios-white" : undefined}
              >
                {line.text}
                {line.kind === "memory" && (
                  <>
                    {ramKb}K
                    {ramKb >= MEMORY_TARGET_KB ? " OK" : ""}
                  </>
                )}
                {index === visibleLines - 1 &&
                  index === BIOS_SCRIPT.length - 1 && (
                    <span className="ogos-bios-cursor">_</span>
                  )}
              </p>
            ))}
          </div>

          <div className="ogos-bios-foot">
            <p>Press DEL to enter SETUP, ESC to skip</p>
            <p>12/11/2004-845PE-6A69VPAAC-00</p>
          </div>
        </div>
      )}

      {phase === "blank" && (
        <div className="ogos-blank-stage" aria-hidden="true">
          <span className="ogos-bios-cursor">_</span>
        </div>
      )}

      {(phase === "ogos" || phase === "fadeout") && (
        <div className="ogos-xp-stage">
          <div className="ogos-xp-logo">
            <OgosFlag />
            <div className="ogos-xp-words">
              <span className="ogos-xp-vendor">
                Oghea<sup>®</sup>
              </span>
              <div className="ogos-xp-main">
                <span className="ogos-xp-name">OgOS</span>
                <span className="ogos-xp-xp">xp</span>
              </div>
              <span className="ogos-xp-edition">Professional</span>
            </div>
          </div>

          <div className="ogos-xp-bar" aria-hidden="true">
            <div className="ogos-xp-bar-run">
              <span />
              <span />
              <span />
            </div>
          </div>

          <div className="ogos-xp-foot">
            <span className="ogos-xp-copy">
              Copyright © 1985-2004 Oghea Systems Inc.
            </span>
            <span className="ogos-xp-corp">Oghea</span>
          </div>
        </div>
      )}

      {booting && phase !== "fadeout" && (
        <button
          type="button"
          className="ogos-skip-btn"
          onClick={() => skipRef.current?.()}
        >
          Pular (Esc)
        </button>
      )}

      {booting && <CrtOverlay />}
    </div>
  );
}
