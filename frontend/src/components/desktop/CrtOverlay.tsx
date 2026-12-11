import { useDisplayStore } from "../../stores/useDisplayStore";
import "./CrtOverlay.css";

/**
 * Efeito de monitor CRT estilo Her Story:
 * - Sem mix-blend-mode isolado (nunca lava o preto nem esconde a UI)
 * - Scanlines finas, vinheta curva escura nos cantos, leve tom azul frio e reflexo de vidro
 */
export function CrtOverlay() {
  const crtEnabled = useDisplayStore((state) => state.crtEnabled);
  if (!crtEnabled) return null;

  return (
    <div className="ogos-crt-overlay" aria-hidden="true">
      <div className="ogos-crt-blue-cast" />
      <div className="ogos-crt-scanlines-layer" />
      <div className="ogos-crt-sweep" />
      <div className="ogos-crt-vignette" />
      <div className="ogos-crt-glare" />
    </div>
  );
}
