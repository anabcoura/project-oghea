import { type ReactNode, useRef } from "react";
import { type AppWindowId, useWindowStore } from "../../stores/useWindowStore";
import { XpIcon } from "./XpIcons";

interface WindowFrameProps {
  id: AppWindowId;
  statusBarText?: string;
  children: ReactNode;
}

type ResizeDir = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

const MIN_WIDTH = 340;
const MIN_HEIGHT = 240;
const TASKBAR_HEIGHT = 30;
const RESIZE_HANDLES: ResizeDir[] = ["n", "s", "e", "w", "ne", "nw", "se", "sw"];

export function WindowFrame({ id, statusBarText, children }: WindowFrameProps) {
  const win = useWindowStore((state) => state.windows[id]);
  const activeWindowId = useWindowStore((state) => state.activeWindowId);
  const closeWindow = useWindowStore((state) => state.closeWindow);
  const minimizeWindow = useWindowStore((state) => state.minimizeWindow);
  const toggleMaximizeWindow = useWindowStore((state) => state.toggleMaximizeWindow);
  const focusWindow = useWindowStore((state) => state.focusWindow);
  const moveWindow = useWindowStore((state) => state.moveWindow);
  const setWindowGeometry = useWindowStore((state) => state.setWindowGeometry);

  const dragOffset = useRef<{ offsetX: number; offsetY: number } | null>(null);

  if (!win.isOpen || (win.isMinimized && win.animation !== "minimize")) {
    return null;
  }

  const isFocused = activeWindowId === id;

  const handleStartResize = (dir: ResizeDir) => (e: React.MouseEvent<HTMLDivElement>) => {
    if (win.isMaximized || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    focusWindow(id);

    const startX = e.clientX;
    const startY = e.clientY;
    const start = {
      x: win.position.x,
      y: win.position.y,
      w: win.size.width,
      h: win.size.height,
    };
    const maxHeightFromTop = window.innerHeight - TASKBAR_HEIGHT;

    const handleMouseMove = (ev: MouseEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      let { x, y, w, h } = start;

      if (dir.includes("e")) {
        w = Math.max(MIN_WIDTH, start.w + dx);
      }
      if (dir.includes("w")) {
        w = Math.max(MIN_WIDTH, start.w - dx);
        x = start.x + (start.w - w);
        if (x < 0) {
          w += x;
          x = 0;
        }
      }
      if (dir.includes("s")) {
        h = Math.max(MIN_HEIGHT, Math.min(start.h + dy, maxHeightFromTop - start.y));
      }
      if (dir.includes("n")) {
        h = Math.max(MIN_HEIGHT, start.h - dy);
        y = start.y + (start.h - h);
        if (y < 0) {
          h += y;
          y = 0;
        }
      }

      setWindowGeometry(id, { x, y, width: w, height: h });
    };

    const handleMouseUp = () => {
      document.body.style.cursor = "";
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };

    document.body.style.cursor = getComputedStyle(e.currentTarget).cursor;
    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
  };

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

  const renderedTop = win.isMaximized ? 0 : win.position.y;
  const renderedHeight = win.isMaximized
    ? window.innerHeight - 34
    : win.size.height;
  const taskbarDrop = Math.max(
    0,
    window.innerHeight - TASKBAR_HEIGHT - (renderedTop + renderedHeight / 2)
  );
  const animationStyle = {
    "--xp-taskbar-y": `${taskbarDrop}px`,
  } as React.CSSProperties;

  const animationClass =
    win.animation === "minimize"
      ? " xp-window-minimizing"
      : win.animation === "restore"
        ? " xp-window-restoring"
        : "";

  return (
    <div
      className={`window xp-window-frame${animationClass}`}
      style={{ ...windowStyle, ...animationStyle }}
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
            Oghea OS XP
          </p>
        </div>
      )}

      {!win.isMaximized &&
        RESIZE_HANDLES.map((dir) => (
          <div
            key={dir}
            className={`xp-resize-handle xp-resize-${dir}`}
            onMouseDown={handleStartResize(dir)}
          />
        ))}
    </div>
  );
}
