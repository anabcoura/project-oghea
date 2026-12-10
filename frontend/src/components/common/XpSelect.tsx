import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "./XpSelect.css";

export interface XpSelectOption {
  value: string;
  label: string;
  iconSrc?: string;
}

interface XpSelectProps {
  value: string;
  options: XpSelectOption[];
  onChange: (value: string) => void;
  id?: string;
  className?: string;
  style?: React.CSSProperties;
  title?: string;
  disabled?: boolean;
}

interface PopupPos {
  left: number;
  top: number;
  width: number;
  maxHeight: number;
}

/**
 * Combobox no estilo Windows XP Luna (substitui <select> nativo).
 * O popup usa portal para nunca ser cortado por janelas com overflow.
 */
export function XpSelect({
  value,
  options,
  onChange,
  id,
  className,
  style,
  title,
  disabled,
}: XpSelectProps) {
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(-1);
  const [pos, setPos] = useState<PopupPos | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const popupRef = useRef<HTMLUListElement | null>(null);

  const selectedIndex = options.findIndex((o) => o.value === value);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : undefined;

  const openPopup = () => {
    if (disabled) return;
    setHighlight(selectedIndex);
    setOpen(true);
  };

  useLayoutEffect(() => {
    if (!open || !buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    const rowHeight = 17;
    const desired = Math.min(options.length * rowHeight + 4, 220);
    const spaceBelow = window.innerHeight - rect.bottom - 34;
    const openUp = spaceBelow < desired && rect.top > spaceBelow;
    const maxHeight = Math.max(60, Math.min(desired, openUp ? rect.top - 8 : spaceBelow));
    setPos({
      left: rect.left,
      top: openUp ? rect.top - maxHeight : rect.bottom - 1,
      width: Math.max(rect.width, 90),
      maxHeight,
    });
  }, [open, options.length]);

  useEffect(() => {
    if (!open) return;
    const handleDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (buttonRef.current?.contains(t) || popupRef.current?.contains(t)) return;
      setOpen(false);
    };
    const handleClose = () => setOpen(false);
    window.addEventListener("mousedown", handleDown, true);
    window.addEventListener("resize", handleClose);
    window.addEventListener("blur", handleClose);
    return () => {
      window.removeEventListener("mousedown", handleDown, true);
      window.removeEventListener("resize", handleClose);
      window.removeEventListener("blur", handleClose);
    };
  }, [open]);

  const commit = (index: number) => {
    const opt = options[index];
    if (opt) onChange(opt.value);
    setOpen(false);
    buttonRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
        e.preventDefault();
        openPopup();
      }
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlight((h) => Math.min(options.length - 1, h + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlight((h) => Math.max(0, h - 1));
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (highlight >= 0) commit(highlight);
    }
  };

  return (
    <>
      <button
        type="button"
        id={id}
        ref={buttonRef}
        title={title}
        disabled={disabled}
        className={`xp-select ${open ? "open" : ""} ${className || ""}`}
        style={style}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => (open ? setOpen(false) : openPopup())}
        onKeyDown={handleKeyDown}
      >
        <span className="xp-select-value">
          {selected?.iconSrc && (
            <img src={selected.iconSrc} alt="" className="xp-select-icon" />
          )}
          <span className="xp-select-label">{selected?.label ?? ""}</span>
        </span>
        <span className="xp-select-arrow" aria-hidden="true" />
      </button>

      {open &&
        pos &&
        createPortal(
          <ul
            ref={popupRef}
            role="listbox"
            className="xp-select-popup"
            style={{
              left: pos.left,
              top: pos.top,
              width: pos.width,
              maxHeight: pos.maxHeight,
            }}
          >
            {options.map((opt, index) => (
              <li
                key={opt.value}
                role="option"
                aria-selected={opt.value === value}
                className={`xp-select-option ${index === highlight ? "highlight" : ""}`}
                onMouseEnter={() => setHighlight(index)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  commit(index);
                }}
              >
                {opt.iconSrc && (
                  <img src={opt.iconSrc} alt="" className="xp-select-icon" />
                )}
                <span>{opt.label}</span>
              </li>
            ))}
          </ul>,
          document.body
        )}
    </>
  );
}
