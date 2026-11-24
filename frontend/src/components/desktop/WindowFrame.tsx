import { type ReactNode, useRef } from "react";
import { type AppWindowId, useWindowStore } from "../../stores/useWindowStore";
import { XpIcon } from "./XpIcons";

interface WindowFrameProps {
  id: AppWindowId;
  statusBarText?: string;
  children: ReactNode;
}

export function WindowFrame({ id, statusBarText, children }: WindowFrameProps) {
  const win = useWindowStore((state) => state.windows[id]);
  const activeWindowId = useWindowStore((state) => state.activeWindowId);
  const closeWindow = useWindowStore((state) => state.closeWindow);
  const minimizeWindow = useWindowStore((state) => state.minimizeWindow);
  const toggleMaximizeWindow = useWindowStore((state) => state.toggleMaximizeWindow);
  const focusWindow = useWindowStore((state) => state.focusWindow);
  const moveWindow = useWindowStore((state) => state.moveWindow);

  const dragOffset = useRef<{ offsetX: number; offsetY: number } | null>(null);

  if (!win.isOpen || win.isMinimized) {
    return null;
  }

  const isFocused = activeWindowId === id;

  const handleMouseDownTitle = (e: React.MouseEvent<HTMLDivElement>) => {
    focusWindow(id);
    if (win.isMaximized) return;

    dragOffset.current = {
      offsetX: e.clientX - win.position.x,
      offsetY: e.clientY - win.position.y,
    };

    const handleMouseMove = (moveEvent: MouseEvent) => {
      if (!dragOffset.current) return;
      const nextX = Math.max(0, moveEvent.clientX - dragOffset.current.offsetX);
      const nextY = Math.max(0, moveEvent.clientY - dragOffset.current.offsetY);
      moveWindow(id, { x: nextX, y: nextY });
    };

    const handleMouseUp = () => {
      dragOffset.current = null;
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
  };

  const windowStyle: React.CSSProperties = win.isMaximized
    ? {
        position: "absolute",
        top: 0,
        left: 0,
        width: "100vw",
        height: "calc(100vh - 34px)",
        zIndex: win.zIndex,
        display: "flex",
        flexDirection: "column",
      }
    : {
        position: "absolute",
        top: win.position.y,
        left: win.position.x,
        width: win.size.width,
        height: win.size.height,
        zIndex: win.zIndex,
        display: "flex",
        flexDirection: "column",
      };

  return (
    <div
      className="window xp-window-frame"
      style={windowStyle}
      onMouseDown={() => focusWindow(id)}
    >
      <div
        className={`title-bar ${!isFocused ? "inactive" : ""}`}
        onMouseDown={handleMouseDownTitle}
        onDoubleClick={() => toggleMaximizeWindow(id)}
        style={{ cursor: win.isMaximized ? "default" : "move", userSelect: "none" }}
      >
        <div className="title-bar-text" style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <XpIcon name={win.icon} size={14} />
          <span>{win.title}</span>
        </div>
        <div className="title-bar-controls" onMouseDown={(e) => e.stopPropagation()}>
          <button aria-label="Minimize" onClick={() => minimizeWindow(id)} />
          <button aria-label="Maximize" onClick={() => toggleMaximizeWindow(id)} />
          <button aria-label="Close" onClick={() => closeWindow(id)} />
        </div>
      </div>

      <div className="window-body xp-window-content">{children}</div>

      {statusBarText && (
        <div className="status-bar">
          <p className="status-bar-field">{statusBarText}</p>
          <p className="status-bar-field" style={{ flex: "0 0 120px" }}>
            Zakaria OS XP
          </p>
        </div>
      )}
    </div>
  );
}
