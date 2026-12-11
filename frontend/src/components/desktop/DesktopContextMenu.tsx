import { useEffect, useLayoutEffect, useRef, useState } from "react";
import "./DesktopContextMenu.css";

export type IconSortMode = "name" | "size" | "type" | "modified";

interface DesktopContextMenuProps {
  x: number;
  y: number;
  sortMode: IconSortMode;
  autoArrange: boolean;
  alignToGrid: boolean;
  showIcons: boolean;
  crtEnabled: boolean;
  onSort: (mode: IconSortMode) => void;
  onToggleAutoArrange: () => void;
  onToggleAlignToGrid: () => void;
  onToggleShowIcons: () => void;
  onToggleCrt: () => void;
  onRefresh: () => void;
  onProperties: () => void;
  onClose: () => void;
}

type MenuEntry =
  | { kind: "separator" }
  | {
      kind: "item";
      label: string;
      mnemonic?: string;
      disabled?: boolean;
      checked?: boolean;
      bullet?: boolean;
      bold?: boolean;
      onClick?: () => void;
      submenu?: MenuEntry[];
    };

function renderLabel(label: string, mnemonic?: string) {
  if (!mnemonic) return label;
  const idx = label.toLowerCase().indexOf(mnemonic.toLowerCase());
  if (idx < 0) return label;
  return (
    <>
      {label.slice(0, idx)}
      <u>{label[idx]}</u>
      {label.slice(idx + 1)}
    </>
  );
}

/** Menu de contexto da Area de Trabalho, fiel ao Windows XP Luna. */
export function DesktopContextMenu(props: DesktopContextMenuProps) {
  const { x, y, onClose } = props;
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState({ left: x, top: y });
  const [openSubmenu, setOpenSubmenu] = useState<number | null>(null);

  const finish = (fn?: () => void) => {
    onClose();
    fn?.();
  };

  const sortItems = (): MenuEntry[] => [
    {
      kind: "item",
      label: "Nome",
      mnemonic: "N",
      bullet: props.sortMode === "name",
      onClick: () => finish(() => props.onSort("name")),
    },
    {
      kind: "item",
      label: "Tamanho",
      mnemonic: "T",
      bullet: props.sortMode === "size",
      onClick: () => finish(() => props.onSort("size")),
    },
    {
      kind: "item",
      label: "Tipo",
      mnemonic: "i",
      bullet: props.sortMode === "type",
      onClick: () => finish(() => props.onSort("type")),
    },
    {
      kind: "item",
      label: "Modificado em",
      mnemonic: "M",
      bullet: props.sortMode === "modified",
      onClick: () => finish(() => props.onSort("modified")),
    },
    { kind: "separator" },
    {
      kind: "item",
      label: "Organizar automaticamente",
      mnemonic: "z",
      checked: props.autoArrange,
      onClick: () => finish(props.onToggleAutoArrange),
    },
    {
      kind: "item",
      label: "Alinhar à grade",
      mnemonic: "g",
      checked: props.alignToGrid,
      onClick: () => finish(props.onToggleAlignToGrid),
    },
    { kind: "separator" },
    {
      kind: "item",
      label: "Mostrar ícones da área de trabalho",
      mnemonic: "o",
      checked: props.showIcons,
      onClick: () => finish(props.onToggleShowIcons),
    },
  ];

  const entries: MenuEntry[] = [
    {
      kind: "item",
      label: "Organizar ícones por",
      mnemonic: "O",
      submenu: sortItems(),
    },
    {
      kind: "item",
      label: "Atualizar",
      mnemonic: "A",
      onClick: () => finish(props.onRefresh),
    },
    { kind: "separator" },
    { kind: "item", label: "Colar", mnemonic: "C", disabled: true },
    { kind: "item", label: "Colar atalho", mnemonic: "s", disabled: true },
    { kind: "separator" },
    {
      kind: "item",
      label: "Novo",
      mnemonic: "N",
      submenu: [
        { kind: "item", label: "Pasta", mnemonic: "P", disabled: true },
        { kind: "item", label: "Atalho", mnemonic: "A", disabled: true },
        { kind: "separator" },
        {
          kind: "item",
          label: "Documento de texto",
          mnemonic: "D",
          disabled: true,
        },
      ],
    },
    { kind: "separator" },
    {
      kind: "item",
      label: "Efeito Monitor CRT",
      mnemonic: "C",
      checked: props.crtEnabled,
      onClick: () => finish(props.onToggleCrt),
    },
    {
      kind: "item",
      label: "Propriedades",
      mnemonic: "r",
      onClick: () => finish(props.onProperties),
    },
  ];

  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const maxLeft = window.innerWidth - rect.width - 2;
    const maxTop = window.innerHeight - rect.height - 32;
    setPos({
      left: Math.max(0, Math.min(x, maxLeft)),
      top: Math.max(0, Math.min(y, maxTop)),
    });
  }, [x, y]);

  useEffect(() => {
    const handleDown = (e: MouseEvent) => {
      if (rootRef.current?.contains(e.target as Node)) return;
      onClose();
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("mousedown", handleDown, true);
    window.addEventListener("keydown", handleKey);
    window.addEventListener("blur", onClose);
    window.addEventListener("resize", onClose);
    return () => {
      window.removeEventListener("mousedown", handleDown, true);
      window.removeEventListener("keydown", handleKey);
      window.removeEventListener("blur", onClose);
      window.removeEventListener("resize", onClose);
    };
  }, [onClose]);

  const renderEntries = (list: MenuEntry[], isSub: boolean) => (
    <ul className={`xp-ctx-list ${isSub ? "xp-ctx-sub" : ""}`}>
      {list.map((entry, index) => {
        if (entry.kind === "separator") {
          return <li key={`sep-${index}`} className="xp-ctx-sep" />;
        }
        const hasSub = Boolean(entry.submenu);
        const isOpen = !isSub && openSubmenu === index;
        return (
          <li
            key={entry.label}
            className={`xp-ctx-item ${entry.disabled ? "disabled" : ""} ${
              isOpen ? "open" : ""
            }`}
            onMouseEnter={() => {
              if (!isSub) setOpenSubmenu(hasSub && !entry.disabled ? index : null);
            }}
            onClick={(e) => {
              e.stopPropagation();
              if (entry.disabled || hasSub) return;
              entry.onClick?.();
            }}
          >
            <span className="xp-ctx-check">
              {entry.checked ? "✔" : entry.bullet ? "●" : ""}
            </span>
            <span className="xp-ctx-label">
              {renderLabel(entry.label, entry.mnemonic)}
            </span>
            {hasSub && <span className="xp-ctx-arrow">▶</span>}
            {hasSub && isOpen && entry.submenu && (
              <div className="xp-ctx-submenu-wrap">
                {renderEntries(entry.submenu, true)}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );

  return (
    <div
      ref={rootRef}
      className="xp-ctx-menu"
      style={{ left: pos.left, top: pos.top }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {renderEntries(entries, false)}
    </div>
  );
}
