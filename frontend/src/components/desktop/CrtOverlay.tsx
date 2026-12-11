import { useDisplayStore } from "../../stores/useDisplayStore";
import "./CrtOverlay.css";

/**
 * Sobreposicao nao-intrusiva de monitor CRT antigo (estilo Her Story),
 * desativavel pelo usuario na Area de Trabalho ou na Barra de Tarefas.
 */
export function CrtOverlay() {
  const crtEnabled = useDisplayStore((state) => state.crtEnabled);
  if (!crtEnabled) return null;

  return (
    <div className="ogos-crt-overlay" aria-hidden="true">
      <div className="ogos-crt-tint" />
      <div className="ogos-crt-phosphor" />
      <div className="ogos-crt-scanlines-layer" />
      <div className="ogos-crt-sweep" />
      <div className="ogos-crt-vignette" />
      <div className="ogos-crt-glare" />
    </div>
  );
}
