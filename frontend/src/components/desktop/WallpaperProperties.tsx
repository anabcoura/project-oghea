import { useRef, useState } from "react";
import { compressWallpaperFile } from "../../utils/compressWallpaper";
import "./WallpaperProperties.css";

const DEFAULT_WALLPAPER = "/xp/bliss.jpg";

const WALLPAPER_GALLERY = [
  { id: "bliss", label: "Bliss (padrão)", src: DEFAULT_WALLPAPER },
  { id: "sunset", label: "Oghea Sunset", src: "/xp/wallpapers/oghea-sunset.svg" },
  { id: "night", label: "Noite em Oghea", src: "/xp/wallpapers/oghea-night.svg" },
  { id: "forest", label: "Floresta", src: "/xp/wallpapers/oghea-forest.svg" },
  { id: "terminal", label: "Terminal Oghea", src: "/xp/wallpapers/oghea-terminal.svg" },
];

interface WallpaperPropertiesProps {
  currentWallpaper: string;
  onApply: (wallpaper: string) => Promise<void>;
  onClose: () => void;
}

function wallpaperLabel(selected: string): string {
  if (!selected || selected === DEFAULT_WALLPAPER) return "Bliss";
  const galleryItem = WALLPAPER_GALLERY.find((item) => item.src === selected);
  return galleryItem ? galleryItem.label : "Imagem enviada";
}

export function WallpaperProperties({
  currentWallpaper,
  onApply,
  onClose,
}: WallpaperPropertiesProps) {
  const [selected, setSelected] = useState(currentWallpaper);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const preview = selected || DEFAULT_WALLPAPER;
  const isUploaded = selected.startsWith("data:");

  const pickGalleryItem = (src: string) => {
    setSelected(src);
    setError("");
    setNotice("");
  };

  const handleFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setBusy(true);
    setError("");
    setNotice("");
    try {
      const dataUrl = await compressWallpaperFile(file);
      setSelected(dataUrl);
      setNotice(
        "Imagem comprimida no navegador (limite de 500 KB). Clique em OK para aplicar."
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Nao foi possivel processar a imagem."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleApply = async () => {
    setBusy(true);
    setError("");
    try {
      await onApply(selected);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Nao foi possivel salvar o papel de parede."
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="xp-props-overlay" style={{ pointerEvents: "none" }}>
      <div
        className="window xp-props-dialog"
        style={{ pointerEvents: "auto" }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="xp-props-title"
      >
        <div className="title-bar">
          <div className="title-bar-text" id="xp-props-title">
            Propriedades de Vídeo
          </div>
          <div className="title-bar-controls">
            <button aria-label="Close" onClick={onClose} disabled={busy} />
          </div>
        </div>
        <div className="window-body">
          <div className="xp-props-monitor">
            <div
              className="xp-props-monitor-screen"
              style={{ backgroundImage: `url("${preview}")` }}
            />
          </div>
          <p className="xp-props-current">
            Plano de fundo: <strong>{wallpaperLabel(selected)}</strong>
          </p>

          <fieldset className="xp-props-gallery">
            <legend>Galeria</legend>
            <div className="xp-props-gallery-grid">
              {WALLPAPER_GALLERY.map((item) => {
                const active =
                  item.id === "bliss"
                    ? selected === "" || selected === item.src
                    : selected === item.src;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`xp-props-thumb ${active ? "selected" : ""}`}
                    aria-pressed={active}
                    onClick={() => pickGalleryItem(item.src)}
                    disabled={busy}
                  >
                    <span
                      className="xp-props-thumb-img"
                      style={{ backgroundImage: `url("${item.src}")` }}
                    />
                    <span className="xp-props-thumb-label">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          <div className="xp-props-upload">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              hidden
              onChange={handleFileChange}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={busy}
            >
              Procurar imagem...
            </button>
            <span className="xp-props-hint">
              JPG, PNG ou WebP até 20 MB. A imagem é comprimida para até 500 KB
              no seu navegador antes de ser enviada.
            </span>
          </div>

          {isUploaded && !notice && (
            <p className="xp-props-notice">
              Usando uma imagem enviada por você.
            </p>
          )}
          {notice && <p className="xp-props-notice">{notice}</p>}
          {error && <p className="xp-props-error">{error}</p>}

          <p className="xp-props-resolution">
            Resolução da tela: <strong>{window.screen.width} por {window.screen.height} pixels</strong>
            {" · "}
            Qualidade da cor: <strong>32 bits</strong>
          </p>

          <div className="xp-props-actions">
            <button type="button" onClick={() => pickGalleryItem("")} disabled={busy}>
              Restaurar padrão
            </button>
            <button type="button" onClick={handleApply} disabled={busy}>
              {busy ? "Aplicando..." : "OK"}
            </button>
            <button type="button" onClick={onClose} disabled={busy}>
              Cancelar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
