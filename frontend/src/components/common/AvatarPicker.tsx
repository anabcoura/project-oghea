import { useEffect, useRef, useState } from "react";
import { XP_AVATAR_OPTIONS } from "../../stores/useSessionStore";
import {
  DEFAULT_PIXEL_OPTIONS,
  type PixelAvatarOptions,
  type PixelMode,
  buildPixelAvatar,
} from "../../utils/pixelAvatar";
import { XpSelect } from "./XpSelect";
import "./AvatarPicker.css";

interface AvatarPickerProps {
  value: string;
  onChange: (avatar: string) => void;
  idPrefix: string;
}

const MODE_OPTIONS = [
  { value: "dither", label: "Dither (granulado retrô)" },
  { value: "pixelate", label: "Pixelizar (blocos)" },
];

const SIZE_OPTIONS = [
  { value: "32", label: "32 × 32 (bem pixelado)" },
  { value: "48", label: "48 × 48" },
  { value: "64", label: "64 × 64" },
  { value: "96", label: "96 × 96 (mais nítido)" },
];

const LEVEL_OPTIONS = [
  { value: "2", label: "2 tons (1-bit)" },
  { value: "3", label: "3 tons" },
  { value: "4", label: "4 tons" },
  { value: "6", label: "6 tons" },
  { value: "8", label: "8 tons" },
];

/** Seletor de avatar: icones do sistema ou upload de foto com pixelizacao/dither. */
export function AvatarPicker({ value, onChange, idPrefix }: AvatarPickerProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [options, setOptions] = useState<PixelAvatarOptions>(DEFAULT_PIXEL_OPTIONS);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState("");

  const presetOptions = XP_AVATAR_OPTIONS.map((opt) => ({
    value: opt.src,
    label: opt.label,
    iconSrc: opt.src,
  }));
  const isCustom = value.startsWith("data:image/");
  const selectValue = isCustom ? "__custom__" : value;
  const selectOptions = isCustom
    ? [{ value: "__custom__", label: "Foto enviada (pixelada)", iconSrc: value }, ...presetOptions]
    : presetOptions;

  useEffect(() => {
    if (!sourceFile) return;
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setProcessing(true);
    buildPixelAvatar(sourceFile, options)
      .then((dataUrl) => {
        if (cancelled) return;
        setError("");
        onChange(dataUrl);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Falha ao processar a imagem.");
      })
      .finally(() => {
        if (!cancelled) setProcessing(false);
      });
    return () => {
      cancelled = true;
    };
    // onChange propositalmente fora das dependencias (evita loop)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceFile, options]);

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError("");
    setSourceFile(file);
  };

  return (
    <div className="avatar-picker">
      <div className="avatar-picker-top">
        <div className="avatar-picker-preview" title="Pré-visualização">
          <img src={value} alt="Avatar" />
        </div>

        <div className="avatar-picker-controls">
          <XpSelect
            id={`${idPrefix}-preset`}
            value={selectValue}
            options={selectOptions}
            onChange={(v) => {
              if (v === "__custom__") return;
              setSourceFile(null);
              setError("");
              onChange(v);
            }}
            style={{ width: "100%" }}
          />

          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              style={{ minWidth: "unset", padding: "0 10px" }}
            >
              Enviar foto do computador...
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/gif,image/webp"
              onChange={handleFile}
              style={{ display: "none" }}
            />
            {processing && <span className="avatar-picker-hint">Processando...</span>}
          </div>
        </div>
      </div>

      {sourceFile && (
        <div className="avatar-picker-fx">
          <div className="avatar-picker-fx-row">
            <label>Efeito:</label>
            <XpSelect
              value={options.mode}
              options={MODE_OPTIONS}
              onChange={(v) => setOptions((o) => ({ ...o, mode: v as PixelMode }))}
              style={{ flex: 1 }}
            />
          </div>
          <div className="avatar-picker-fx-row">
            <label>Resolução:</label>
            <XpSelect
              value={String(options.size)}
              options={SIZE_OPTIONS}
              onChange={(v) => setOptions((o) => ({ ...o, size: Number(v) }))}
              style={{ flex: 1 }}
            />
          </div>
          <div className="avatar-picker-fx-row">
            <label>Cores:</label>
            <XpSelect
              value={String(options.levels)}
              options={LEVEL_OPTIONS}
              onChange={(v) => setOptions((o) => ({ ...o, levels: Number(v) }))}
              style={{ flex: 1 }}
            />
          </div>
          <div className="field-row" style={{ marginTop: 2 }}>
            <input
              id={`${idPrefix}-gray`}
              type="checkbox"
              checked={options.grayscale}
              onChange={(e) => setOptions((o) => ({ ...o, grayscale: e.target.checked }))}
            />
            <label htmlFor={`${idPrefix}-gray`}>Tons de cinza (estilo Game Boy)</label>
          </div>
        </div>
      )}

      {error && <div className="avatar-picker-error">{error}</div>}
    </div>
  );
}
