import { useEffect, useState } from "react";
import {
  type UserProfile,
  useSessionStore,
} from "../../stores/useSessionStore";
import { useAolStore } from "../../stores/useAolStore";
import { type AppWindowId, useWindowStore } from "../../stores/useWindowStore";
import { FEATURES } from "../../config/features";
import { useConnectionStore } from "../../stores/useConnectionStore";
import { useDisplayStore } from "../../stores/useDisplayStore";
import { VolumeControl } from "./VolumeControl";
import { XpIcon } from "./XpIcons";
import { XpSelect } from "../common/XpSelect";
import { playXpShutdownSound } from "../../utils/pcSoundscape";

export function Taskbar() {
  const [startOpen, setStartOpen] = useState(false);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const currentUser = useSessionStore((state) => state.currentUser);
  const actingAs = useSessionStore((state) => state.actingAs);
  const beginLogoff = useSessionStore((state) => state.beginLogoff);
  const switchPersona = useSessionStore((state) => state.switchPersona);
  const contacts = useAolStore((state) => state.contacts);

  const connectionStatus = useConnectionStore((state) => state.status);
  const openDialer = useConnectionStore((state) => state.openDialer);
  const crtEnabled = useDisplayStore((state) => state.crtEnabled);
  const toggleCrt = useDisplayStore((state) => state.toggleCrt);

  const windows = useWindowStore((state) => state.windows);
  const activeWindowId = useWindowStore((state) => state.activeWindowId);
  const openWindow = useWindowStore((state) => state.openWindow);
  const focusWindow = useWindowStore((state) => state.focusWindow);
  const minimizeWindow = useWindowStore((state) => state.minimizeWindow);
  const resetWindows = useWindowStore((state) => state.resetWindows);

  if (!currentUser) return null;

  const npcContacts = contacts.filter((c) => c.isNpc);
  const dynamicNpcs: UserProfile[] = npcContacts.map((c) => ({
    id: c.id,
    ownerDiscordId: currentUser.ownerDiscordId,
    name: c.name,
    avatar: c.avatar,
    role: "player",
    isNpc: true,
  }));

  const openWindowsList = Object.values(windows).filter((w) => w.isOpen);
  const clockText = now.toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const clockTitle = now.toLocaleDateString("pt-BR", {
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
  });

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
    useConnectionStore.getState().cancelDialing();
    resetWindows();
    playXpShutdownSound();
    beginLogoff(3400);
  };

  return (
    <>
      {startOpen && (
        <div className="xp-start-menu">
          <div className="xp-start-header">
            <div className="xp-start-avatar">
              {currentUser.avatar.startsWith("/") ||
              currentUser.avatar.startsWith("data:image/") ? (
                <img
                  src={currentUser.avatar}
                  alt={currentUser.name}
                  style={{
                    width: "100%",
                    height: "100%",
                    objectFit: "cover",
                    imageRendering: "pixelated",
                  }}
                />
              ) : (
                <XpIcon
                  name={currentUser.role === "master" ? "avatar-master" : "avatar-player"}
                  size={42}
                />
              )}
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
              {FEATURES.SOCIAL_APP_ENABLED && (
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
              )}

              {FEATURES.AIM_APP_ENABLED && (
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
              )}

              {FEATURES.BANK_APP_ENABLED && (
                <button
                  className="xp-start-item"
                  onClick={() => handleLaunchFromStart("bank")}
                >
                  <XpIcon name="bank" size={30} />
                  <div>
                    <strong>Oghea Bank 2004</strong>
                    <small>Gerenciador Financeiro</small>
                  </div>
                </button>
              )}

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
                <p>
                  Conexão:{" "}
                  {connectionStatus === "connected"
                    ? "OgheaNet 56.0 Kbps"
                    : connectionStatus === "dialing"
                      ? "Discando..."
                      : "Desconectada"}
                </p>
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
          {currentUser.role === "master" && dynamicNpcs.length > 0 && (
            <div className="xp-impersonation-selector" title="Selecionar qual NPC você está controlando">
              <span>Controlando NPC:</span>
              <XpSelect
                value={actingAs?.id || dynamicNpcs[0]?.id || ""}
                options={dynamicNpcs.map((p) => ({ value: p.id, label: p.name }))}
                onChange={(npcId) => {
                  const found = dynamicNpcs.find((p) => p.id === npcId);
                  if (found) switchPersona(found);
                }}
                style={{ width: 130, height: 18, minHeight: 18 }}
              />
            </div>
          )}
          <VolumeControl />
          <button
            type="button"
            className="xp-tray-button"
            title={
              crtEnabled
                ? "Efeito Monitor CRT ativado — clique para desativar"
                : "Efeito Monitor CRT desativado — clique para ativar"
            }
            onClick={toggleCrt}
            style={{ opacity: crtEnabled ? 1 : 0.6 }}
          >
            <XpIcon name="master" size={14} />
          </button>
          <button
            type="button"
            className={`xp-tray-button xp-tray-connection ${connectionStatus}`}
            title={
              connectionStatus === "connected"
                ? "OgheaNet conectada a 56.000 bps — clique para abrir o discador"
                : connectionStatus === "dialing"
                  ? "Discando para OgheaNet..."
                  : "Internet desconectada — clique para abrir o discador"
            }
            onClick={openDialer}
          >
            <XpIcon name="network-tray" size={15} />
            <span>
              {connectionStatus === "connected"
                ? "56.0 Kbps"
                : connectionStatus === "dialing"
                  ? "Discando..."
                  : "Desconectado"}
            </span>
          </button>
          <span className="xp-tray-clock" title={clockTitle}>{clockText}</span>
        </div>
      </footer>
    </>
  );
}
