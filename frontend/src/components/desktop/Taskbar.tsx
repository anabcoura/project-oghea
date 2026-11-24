import { useState } from "react";
import { MASTER_NPCS, useSessionStore } from "../../stores/useSessionStore";
import { type AppWindowId, useWindowStore } from "../../stores/useWindowStore";
import { XpIcon } from "./XpIcons";

export function Taskbar() {
  const [startOpen, setStartOpen] = useState(false);

  const currentUser = useSessionStore((state) => state.currentUser);
  const actingAs = useSessionStore((state) => state.actingAs);
  const logoff = useSessionStore((state) => state.logoff);
  const switchPersona = useSessionStore((state) => state.switchPersona);

  const windows = useWindowStore((state) => state.windows);
  const activeWindowId = useWindowStore((state) => state.activeWindowId);
  const openWindow = useWindowStore((state) => state.openWindow);
  const focusWindow = useWindowStore((state) => state.focusWindow);
  const minimizeWindow = useWindowStore((state) => state.minimizeWindow);
  const resetWindows = useWindowStore((state) => state.resetWindows);

  if (!currentUser) return null;

  const openWindowsList = Object.values(windows).filter((w) => w.isOpen);

  const handleTaskbarWindowClick = (id: AppWindowId) => {
    const target = windows[id];
    if (target.isMinimized) {
      focusWindow(id);
    } else if (activeWindowId === id) {
      minimizeWindow(id);
    } else {
      focusWindow(id);
    }
  };

  const handleLaunchFromStart = (id: AppWindowId) => {
    openWindow(id);
    setStartOpen(false);
  };

  const handleLogoff = () => {
    setStartOpen(false);
    resetWindows();
    logoff();
  };

  return (
    <>
      {startOpen && (
        <div className="xp-start-menu">
          <div className="xp-start-header">
            <div className="xp-start-avatar">
              <XpIcon
                name={currentUser.role === "master" ? "avatar-master" : "avatar-player"}
                size={42}
              />
            </div>
            <div className="xp-start-user-details">
              <span className="xp-start-username">{currentUser.name}</span>
              {currentUser.role === "master" && actingAs && (
                <span className="xp-start-acting-badge">
                  Controlando NPC: {actingAs.name}
                </span>
              )}
            </div>
          </div>

          <hr className="xp-start-orange-hr" />

          <div className="xp-start-body">
            <div className="xp-start-left">
              <button
                className="xp-start-item"
                onClick={() => handleLaunchFromStart("social")}
              >
                <XpIcon name="ie6" size={30} />
                <div>
                  <strong>Internet</strong>
                  <small>Internet Explorer</small>
                </div>
              </button>

              <button
                className="xp-start-item"
                onClick={() => handleLaunchFromStart("aol")}
              >
                <XpIcon name="aol" size={30} />
                <div>
                  <strong>AOL Instant Messenger</strong>
                  <small>Bate-papo em tempo real</small>
                </div>
              </button>

              <button
                className="xp-start-item"
                onClick={() => handleLaunchFromStart("bank")}
              >
                <XpIcon name="bank" size={30} />
                <div>
                  <strong>Zakaria Bank 2004</strong>
                  <small>Gerenciador Financeiro</small>
                </div>
              </button>

              {currentUser.role === "master" && (
                <button
                  className="xp-start-item xp-start-item-master"
                  onClick={() => handleLaunchFromStart("master")}
                >
                  <XpIcon name="master" size={30} />
                  <div>
                    <strong>Painel de Controle</strong>
                    <small>Controlar Fichas, NPCs, IA e Banco</small>
                  </div>
                </button>
              )}
            </div>

            <div className="xp-start-right">
              <div className="xp-start-info-box">
                <strong>Sessão Atual</strong>
                <p>Conta: {currentUser.name}</p>
                {currentUser.role === "master" && <p>NPC Ativo: {actingAs?.name}</p>}
                <p>Modo: {currentUser.role === "master" ? "Mestre (Admin)" : "Jogador"}</p>
              </div>
            </div>
          </div>

          <div className="xp-start-footer">
            <button className="xp-logoff-btn" onClick={handleLogoff}>
              <XpIcon name="logoff-key" size={22} />
              <span>Fazer Logoff</span>
            </button>
          </div>
        </div>
      )}

      <footer className="xp-taskbar">
        <img
          src="/xp/icons/start.png"
          alt="start"
          className={`xp-start-img-btn ${startOpen ? "active" : ""}`}
          onClick={() => setStartOpen((prev) => !prev)}
        />

        <div className="xp-taskbar-windows">
          {openWindowsList.map((win) => {
            const isActive = activeWindowId === win.id && !win.isMinimized;
            return (
              <button
                key={win.id}
                className={`xp-taskbar-tab ${isActive ? "active" : ""}`}
                onClick={() => handleTaskbarWindowClick(win.id)}
              >
                <XpIcon name={win.icon} size={15} />
                <span className="xp-taskbar-tab-title">{win.title}</span>
              </button>
            );
          })}
        </div>

        <div className="xp-system-tray">
          {currentUser.role === "master" && (
            <div className="xp-impersonation-selector" title="Selecionar qual NPC você está controlando">
              <span>Controlando NPC:</span>
              <select
                value={actingAs?.id || MASTER_NPCS[0].id}
                onChange={(e) => {
                  const found = MASTER_NPCS.find((p) => p.id === e.target.value);
                  if (found) switchPersona(found);
                }}
              >
                {MASTER_NPCS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <span className="xp-tray-icon" title="Volume">
            <XpIcon name="sound-tray" size={15} />
          </span>
          <span className="xp-tray-icon" title="Conexão Local Ativa (100 Mbps)">
            <XpIcon name="network-tray" size={15} />
          </span>
          <span className="xp-tray-clock">16:45</span>
        </div>
      </footer>
    </>
  );
}
