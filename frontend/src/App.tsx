import { useCallback, useEffect, useRef, useState } from "react";
import { type UserProfile, useSessionStore } from "./stores/useSessionStore";
import { useWindowStore } from "./stores/useWindowStore";
import { useAolStore } from "./stores/useAolStore";
import { apiFetch } from "./services/api";
import { FEATURES } from "./config/features";
import { LoginScreen } from "./components/desktop/LoginScreen";
import { BootScreen } from "./components/desktop/BootScreen";
import { WindowFrame } from "./components/desktop/WindowFrame";
import { Taskbar } from "./components/desktop/Taskbar";
import { MasterNpcManager } from "./components/desktop/MasterPanel";
import { type XpIconName, XpIcon } from "./components/desktop/XpIcons";
import {
  DesktopContextMenu,
  type IconSortMode,
} from "./components/desktop/DesktopContextMenu";
import { WallpaperProperties } from "./components/desktop/WallpaperProperties";
import { DialerDialog } from "./components/desktop/DialerDialog";
import { AimSoundEffects } from "./components/desktop/AimSoundEffects";
import { CrtOverlay } from "./components/desktop/CrtOverlay";
import { PcSoundscape } from "./components/desktop/PcSoundscape";
import { playXpStartupSound } from "./utils/pcSoundscape";
import { useConnectionStore } from "./stores/useConnectionStore";
import { useDisplayStore } from "./stores/useDisplayStore";
import type { AppWindowId } from "./stores/useWindowStore";
import { AolMessenger } from "./apps/aol-messenger/AolMessenger";
import "./components/desktop/Desktop.css";

type DesktopIconPosition = { x: number; y: number };

interface DesktopPrefs {
  sortMode: IconSortMode;
  autoArrange: boolean;
  alignToGrid: boolean;
  showIcons: boolean;
  positions: Record<string, DesktopIconPosition>;
}

const DESKTOP_PREFS_PREFIX = "oghea_desktop_prefs_";
const WALLPAPER_STORAGE_PREFIX = "oghea_wallpaper_";
const ICON_SLOT_WIDTH = 100;
const ICON_SLOT_HEIGHT = 92;
const ICON_MARGIN = 12;
const ICON_GRID = 16;
const TASKBAR_HEIGHT = 34;
const ICON_WIDTH = 92;

function loadDesktopPrefs(accountId: string): DesktopPrefs | null {
  try {
    const raw = localStorage.getItem(`${DESKTOP_PREFS_PREFIX}${accountId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DesktopPrefs>;
    const positions: Record<string, DesktopIconPosition> = {};
    for (const [id, pos] of Object.entries(parsed.positions || {})) {
      if (pos && Number.isFinite(pos.x) && Number.isFinite(pos.y)) {
        positions[id] = { x: Number(pos.x), y: Number(pos.y) };
      }
    }
    return {
      sortMode:
        parsed.sortMode === "name" ||
        parsed.sortMode === "size" ||
        parsed.sortMode === "modified"
          ? parsed.sortMode
          : "type",
      autoArrange: parsed.autoArrange !== false,
      alignToGrid: parsed.alignToGrid !== false,
      showIcons: parsed.showIcons !== false,
      positions,
    };
  } catch {
    return null;
  }
}

function saveDesktopPrefs(accountId: string, prefs: DesktopPrefs) {
  try {
    localStorage.setItem(
      `${DESKTOP_PREFS_PREFIX}${accountId}`,
      JSON.stringify(prefs)
    );
  } catch {
    // Ignora quota ou storage bloqueado
  }
}

function loadLocalWallpaper(accountId: string): string {
  try {
    return localStorage.getItem(`${WALLPAPER_STORAGE_PREFIX}${accountId}`) || "";
  } catch {
    return "";
  }
}

function saveLocalWallpaper(accountId: string, wallpaper: string) {
  try {
    if (wallpaper) {
      localStorage.setItem(`${WALLPAPER_STORAGE_PREFIX}${accountId}`, wallpaper);
    } else {
      localStorage.removeItem(`${WALLPAPER_STORAGE_PREFIX}${accountId}`);
    }
  } catch {
    // Ignora quota ou storage bloqueado
  }
}

const DEFAULT_DESKTOP_PREFS: DesktopPrefs = {
  sortMode: "type",
  autoArrange: true,
  alignToGrid: true,
  showIcons: true,
  positions: {},
};

function App() {
  const user = useSessionStore((state) => state.currentUser);
  const actingAs = useSessionStore((state) => state.actingAs);
  const isLoggingOff = useSessionStore((state) => state.isLoggingOff);
  const backendAvailable = useSessionStore((state) => state.backendAvailable);
  const initAuth = useSessionStore((state) => state.initAuth);
  const syncActingAs = useSessionStore((state) => state.syncActingAs);
  const openWindow = useWindowStore((state) => state.openWindow);
  const closeWindow = useWindowStore((state) => state.closeWindow);

  const contacts = useAolStore((state) => state.contacts);
  const syncFromBackend = useAolStore((state) => state.syncFromBackend);
  const connectWebSocket = useAolStore((state) => state.connectWebSocket);

  const [masterTab, setMasterTab] = useState<"fichas" | "social" | "banco" | "ia">("ia");
  // Boot sempre roda ao entrar/recarregar a pagina (so pula no retorno imediato do redirect Discord OAuth)
  const [bootDone, setBootDone] = useState(() => {
    if (typeof window === "undefined") return true;
    try {
      if (sessionStorage.getItem("oghea_oauth_return") === "1") {
        sessionStorage.removeItem("oghea_oauth_return");
        return true;
      }
    } catch {
      // storage bloqueado: segue com o boot normal
    }
    return false;
  });
  const [pcPoweredOn, setPcPoweredOn] = useState(false);
  const [bootWelcomeActive, setBootWelcomeActive] = useState(false);

  const handlePowerOn = useCallback(() => {
    setPcPoweredOn(true);
  }, []);

  const handleBootComplete = useCallback(() => {
    setBootWelcomeActive(true);
    setBootDone(true);
    playXpStartupSound();
  }, []);

  // Mantem a tela "Bem-vindo" por 5 segundos enquanto o som de startup do OgOS XP toca
  useEffect(() => {
    if (!bootWelcomeActive) return;
    const timer = window.setTimeout(() => {
      setBootWelcomeActive(false);
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [bootWelcomeActive]);

  // Se voltou do redirect Discord OAuth (bootDone ja true), religa o ambiente sonoro na primeira interacao
  useEffect(() => {
    if (!bootDone || pcPoweredOn) return;
    const resume = () => setPcPoweredOn(true);
    window.addEventListener("pointerdown", resume, { once: true });
    window.addEventListener("keydown", resume, { once: true });
    return () => {
      window.removeEventListener("pointerdown", resume);
      window.removeEventListener("keydown", resume);
    };
  }, [bootDone, pcPoweredOn]);

  const connectionStatus = useConnectionStore((state) => state.status);
  const dialerOpen = useConnectionStore((state) => state.dialerOpen);
  const crtEnabled = useDisplayStore((state) => state.crtEnabled);
  const toggleCrt = useDisplayStore((state) => state.toggleCrt);
  const connectionLoginUserId = useRef<string | null>(null);

  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [propsOpen, setPropsOpen] = useState(false);
  const [viewport, setViewport] = useState(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
  }));
  const [draggingIconId, setDraggingIconId] = useState<string | null>(null);
  const dragState = useRef<{
    id: string;
    offsetX: number;
    offsetY: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);
  const suppressIconClick = useRef(false);
  const closeCtxMenu = useCallback(() => setCtxMenu(null), []);
  const userId = user?.id;

  const [desktopPrefsState, setDesktopPrefsState] = useState<{
    ownerId: string | null;
    prefs: DesktopPrefs;
  }>({ ownerId: null, prefs: DEFAULT_DESKTOP_PREFS });

  const [wallpaperState, setWallpaperState] = useState<{
    ownerId: string | null;
    wallpaper: string;
  }>({ ownerId: null, wallpaper: "" });

  const desktopOwnerId = userId ?? null;
  if (desktopPrefsState.ownerId !== desktopOwnerId) {
    setDesktopPrefsState({
      ownerId: desktopOwnerId,
      prefs: userId
        ? loadDesktopPrefs(userId) || DEFAULT_DESKTOP_PREFS
        : DEFAULT_DESKTOP_PREFS,
    });
  }

  const {
    sortMode,
    autoArrange,
    alignToGrid,
    showIcons,
    positions: iconPositions,
  } = desktopPrefsState.prefs;

  const updateDesktopPrefs = (patch: Partial<DesktopPrefs>) => {
    setDesktopPrefsState((state) => ({
      ...state,
      prefs: { ...state.prefs, ...patch },
    }));
  };

  const setIconPositions = (
    updater: (
      prev: Record<string, DesktopIconPosition>
    ) => Record<string, DesktopIconPosition>
  ) => {
    setDesktopPrefsState((state) => ({
      ...state,
      prefs: { ...state.prefs, positions: updater(state.prefs.positions) },
    }));
  };

  const handleRefreshDesktop = () => {
    setRefreshing(true);
    window.setTimeout(() => setRefreshing(false), 180);
  };

  const handleDesktopContextMenu = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    // Campos de texto mantem o menu nativo (copiar/colar)
    if (target.closest("input, textarea, [contenteditable='true']")) return;
    e.preventDefault();
    if (
      target.closest(
        ".xp-window-frame, .xp-taskbar, .xp-start-menu, .xp-ctx-menu, .xp-props-dialog"
      )
    ) {
      setCtxMenu(null);
      return;
    }
    setCtxMenu({ x: e.clientX, y: e.clientY });
  };

  useEffect(() => {
    void initAuth();
  }, [initAuth]);

  useEffect(() => {
    if (user && backendAvailable) {
      void syncFromBackend();
      connectWebSocket();
    }
  }, [user, backendAvailable, syncFromBackend, connectWebSocket]);

  useEffect(() => {
    if (!userId) {
      connectionLoginUserId.current = null;
      return;
    }
    if (connectionLoginUserId.current === userId) return;
    connectionLoginUserId.current = userId;

    const connection = useConnectionStore.getState();
    connection.resetForLogin();
    if (connection.autoConnect) {
      connection.startDialing();
    }
  }, [userId]);

  useEffect(() => {
    if (connectionStatus !== "disconnected") return;
    closeWindow("social");
    closeWindow("aol");
    closeWindow("bank");
  }, [connectionStatus, closeWindow]);

  useEffect(() => {
    if (user?.role !== "master") return;
    const npcs: UserProfile[] = contacts
      .filter((c) => c.isNpc)
      .map((c) => ({
        id: c.id,
        ownerDiscordId: user.ownerDiscordId,
        name: c.name,
        avatar: c.avatar,
        role: "player",
        isNpc: true,
      }));
    syncActingAs(npcs);
  }, [user, contacts, syncActingAs]);

  useEffect(() => {
    if (userId && desktopPrefsState.ownerId === userId) {
      saveDesktopPrefs(userId, desktopPrefsState.prefs);
    }
  }, [userId, desktopPrefsState]);

  useEffect(() => {
    if (!userId || !backendAvailable) return;
    let cancelled = false;
    void apiFetch<{ wallpaper: string }>(
      `/api/xp-accounts/${encodeURIComponent(userId)}/wallpaper`
    )
      .then((data) => {
        if (!cancelled) {
          setWallpaperState({
            ownerId: userId,
            wallpaper: data.wallpaper || "",
          });
        }
      })
      .catch(() => {
        // Sem wallpaper salvo ou API indisponivel: mantem o Bliss padrao.
      });
    return () => {
      cancelled = true;
    };
  }, [userId, backendAvailable]);

  const handleApplyWallpaper = useCallback(
    async (nextWallpaper: string) => {
      if (!userId) {
        throw new Error("Nenhum personagem carregado.");
      }
      if (backendAvailable) {
        const data = await apiFetch<{ wallpaper: string }>(
          `/api/xp-accounts/${encodeURIComponent(userId)}/wallpaper`,
          {
            method: "PATCH",
            body: JSON.stringify({ wallpaper: nextWallpaper }),
          }
        );
        setWallpaperState({
          ownerId: userId,
          wallpaper: data.wallpaper || "",
        });
        saveLocalWallpaper(userId, data.wallpaper || "");
      } else {
        saveLocalWallpaper(userId, nextWallpaper);
        setWallpaperState({ ownerId: userId, wallpaper: nextWallpaper });
      }
    },
    [userId, backendAvailable]
  );

  useEffect(() => {
    const handleResize = () =>
      setViewport({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  if (!bootDone) {
    return (
      <>
        <PcSoundscape
          active={pcPoweredOn}
          foleyEnabled={false}
          hddAmbientEnabled={false}
        />
        <BootScreen
          onPowerOn={handlePowerOn}
          onComplete={handleBootComplete}
        />
      </>
    );
  }

  if (!user || isLoggingOff) {
    return (
      <>
        <PcSoundscape
          active={pcPoweredOn}
          foleyEnabled={!bootWelcomeActive && !isLoggingOff}
          hddAmbientEnabled
        />
        <LoginScreen
          bootWelcome={bootWelcomeActive}
          loggingOff={isLoggingOff}
          loggingOffUserName={user?.name}
        />
        <CrtOverlay />
      </>
    );
  }

  const activeProfileName = actingAs ? actingAs.name : user.name;
  const wallpaper =
    wallpaperState.ownerId === user.id
      ? wallpaperState.wallpaper
      : backendAvailable
        ? ""
        : loadLocalWallpaper(user.id);

  interface DesktopIconDef {
    id: string;
    label: string;
    icon: XpIconName;
    size: number;
    windowId: AppWindowId;
  }
  const desktopIcons: DesktopIconDef[] = [
    ...(FEATURES.SOCIAL_APP_ENABLED
      ? [{ id: "social", label: "Internet Explorer", icon: "ie6" as XpIconName, size: 42, windowId: "social" as AppWindowId }]
      : []),
    ...(FEATURES.AIM_APP_ENABLED
      ? [{ id: "aol", label: "AOL Messenger", icon: "aol" as XpIconName, size: 44, windowId: "aol" as AppWindowId }]
      : []),
    ...(FEATURES.BANK_APP_ENABLED
      ? [{ id: "bank", label: "Oghea Bank", icon: "bank" as XpIconName, size: 42, windowId: "bank" as AppWindowId }]
      : []),
    ...(user.role === "master"
      ? [{ id: "master", label: "Painel do Mestre", icon: "master" as XpIconName, size: 42, windowId: "master" as AppWindowId }]
      : []),
  ];
  const sortedDesktopIcons =
    sortMode === "name"
      ? [...desktopIcons].sort((a, b) => a.label.localeCompare(b.label, "pt-BR"))
      : desktopIcons;

  const iconAreaHeight = Math.max(
    ICON_SLOT_HEIGHT,
    viewport.height - TASKBAR_HEIGHT
  );
  const rowsPerColumn = Math.max(
    1,
    Math.floor((iconAreaHeight - ICON_MARGIN * 2) / ICON_SLOT_HEIGHT)
  );
  const defaultIconPositions: Record<string, DesktopIconPosition> = {};
  sortedDesktopIcons.forEach((item, index) => {
    const column = Math.floor(index / rowsPerColumn);
    const row = index % rowsPerColumn;
    defaultIconPositions[item.id] = {
      x: ICON_MARGIN + column * ICON_SLOT_WIDTH,
      y: ICON_MARGIN + row * ICON_SLOT_HEIGHT,
    };
  });

  const effectiveIconPositions: Record<string, DesktopIconPosition> = {};
  for (const item of sortedDesktopIcons) {
    effectiveIconPositions[item.id] = autoArrange
      ? defaultIconPositions[item.id]
      : iconPositions[item.id] || defaultIconPositions[item.id];
  }

  const clampIconPosition = (pos: DesktopIconPosition): DesktopIconPosition => ({
    x: Math.max(0, Math.min(pos.x, viewport.width - ICON_WIDTH)),
    y: Math.max(
      0,
      Math.min(pos.y, viewport.height - TASKBAR_HEIGHT - ICON_SLOT_HEIGHT)
    ),
  });

  const gridSnap = (pos: DesktopIconPosition): DesktopIconPosition =>
    alignToGrid
      ? {
          x: Math.round(pos.x / ICON_GRID) * ICON_GRID,
          y: Math.round(pos.y / ICON_GRID) * ICON_GRID,
        }
      : pos;

  const handleIconPointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    iconId: string
  ) => {
    if (e.button !== 0 || autoArrange) return;
    const pos = effectiveIconPositions[iconId];
    dragState.current = {
      id: iconId,
      offsetX: e.clientX - pos.x,
      offsetY: e.clientY - pos.y,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
    };
    setDraggingIconId(iconId);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleIconPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragState.current;
    if (!drag) return;
    if (!drag.moved) {
      if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < 4) {
        return;
      }
      drag.moved = true;
    }
    const next = clampIconPosition({
      x: e.clientX - drag.offsetX,
      y: e.clientY - drag.offsetY,
    });
    setIconPositions((prev) => ({ ...prev, [drag.id]: next }));
  };

  const handleIconPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragState.current;
    if (!drag) return;
    dragState.current = null;
    setDraggingIconId(null);
    if (!drag.moved) return;
    suppressIconClick.current = true;
    const released = clampIconPosition({
      x: e.clientX - drag.offsetX,
      y: e.clientY - drag.offsetY,
    });
    setIconPositions((prev) => ({
      ...prev,
      [drag.id]: gridSnap(released),
    }));
    window.setTimeout(() => {
      suppressIconClick.current = false;
    }, 0);
  };

  const handleIconPointerCancel = () => {
    dragState.current = null;
    setDraggingIconId(null);
  };

  const handleToggleAutoArrange = () => {
    if (autoArrange) {
      setIconPositions((prev) => ({ ...prev, ...effectiveIconPositions }));
    }
    updateDesktopPrefs({ autoArrange: !autoArrange });
  };

  const handleToggleAlignToGrid = () => {
    const next = !alignToGrid;
    if (next && !autoArrange) {
      setIconPositions((prev) => {
        const updated = { ...prev };
        for (const item of sortedDesktopIcons) {
          const pos = prev[item.id] || defaultIconPositions[item.id];
          updated[item.id] = {
            x: Math.round(pos.x / ICON_GRID) * ICON_GRID,
            y: Math.round(pos.y / ICON_GRID) * ICON_GRID,
          };
        }
        return updated;
      });
    }
    updateDesktopPrefs({ alignToGrid: next });
  };

  return (
    <>
      <PcSoundscape active={pcPoweredOn} foleyEnabled hddAmbientEnabled />
      <div
        className="xp-desktop"
        style={
          wallpaper
            ? { backgroundImage: `url("${wallpaper}")` }
            : undefined
        }
        onContextMenu={handleDesktopContextMenu}
      >
      {/* 1. Ícones da Área de Trabalho (42px) */}
      {showIcons && !refreshing && (
        <div className="xp-desktop-icons">
          {sortedDesktopIcons.map((item) => (
            <button
              key={item.id}
              className={`xp-desktop-icon ${
                autoArrange ? "arranged" : "draggable"
              } ${draggingIconId === item.id ? "dragging" : ""}`}
              style={{
                left: effectiveIconPositions[item.id].x,
                top: effectiveIconPositions[item.id].y,
              }}
              onClick={() => {
                if (suppressIconClick.current) return;
                openWindow(item.windowId);
              }}
              onPointerDown={(e) => handleIconPointerDown(e, item.id)}
              onPointerMove={handleIconPointerMove}
              onPointerUp={handleIconPointerUp}
              onPointerCancel={handleIconPointerCancel}
            >
              <span className="xp-desktop-icon-glyph">
                <XpIcon name={item.icon} size={item.size} />
              </span>
              <span className="xp-desktop-icon-label">{item.label}</span>
            </button>
          ))}
        </div>
      )}

      {/* 2. Janela: Rede Social + Ficha Diegética no Internet Explorer 6 */}
      {FEATURES.SOCIAL_APP_ENABLED && (
        <WindowFrame
          id="social"
          statusBarText={`Conectado a http://www.ogheanet.com.br/perfil/${activeProfileName}`}
        >
          <div className="ie6-toolbar">
            <button className="ie6-nav-btn">
              <img src="/xp/icons/back.png" alt="Voltar" />
              <span>Voltar</span>
            </button>
            <button className="ie6-nav-btn">
              <img src="/xp/icons/forward.png" alt="Avançar" />
            </button>
            <button className="ie6-nav-btn">
              <img src="/xp/icons/stop.png" alt="Parar" />
            </button>
            <button className="ie6-nav-btn">
              <img src="/xp/icons/refresh.png" alt="Atualizar" />
            </button>
            <button className="ie6-nav-btn">
              <img src="/xp/icons/home.png" alt="Início" />
            </button>
          </div>

          <div style={{ display: "flex", gap: 6, marginBottom: 10, alignItems: "center" }}>
            <label htmlFor="ie-url">Endereço:</label>
            <input
              id="ie-url"
              type="text"
              readOnly
              value={`http://www.ogheanet.com.br/perfil/${activeProfileName.toLowerCase()}`}
              style={{ flex: 1 }}
            />
            <button>Ir</button>
          </div>

          <fieldset>
            <legend>Perfil e Ficha de {activeProfileName}</legend>
            <p>
              <strong>Recado de Perfil:</strong> &quot;Vivendo um dia de cada vez nos anos 2000...&quot;
            </p>
            <div style={{ marginTop: 10, display: "grid", gap: 6 }}>
              <div>
                <label>Força / Vigor:</label>
                <progress max="100" value="75" style={{ width: "100%" }} />
              </div>
              <div>
                <label>Intelecto / Investigação:</label>
                <progress max="100" value="90" style={{ width: "100%" }} />
              </div>
              <div>
                <label>Carisma / Reputação Social:</label>
                <progress max="100" value="60" style={{ width: "100%" }} />
              </div>
            </div>
          </fieldset>
        </WindowFrame>
      )}

      {/* 3. Janela: AOL Instant Messenger Funcional */}
      {FEATURES.AIM_APP_ENABLED && (
        <WindowFrame id="aol" statusBarText={`AIM 5.9 - Conectado como: ${activeProfileName}`}>
          <AolMessenger />
        </WindowFrame>
      )}

      {/* 4. Janela: Oghea Bank (Internet Banking Anos 2000) */}
      {FEATURES.BANK_APP_ENABLED && (
        <WindowFrame id="bank" statusBarText="Ambiente Seguro SSL 128-bit - Oghea Bank">
          <fieldset>
            <legend>Conta Corrente de {activeProfileName}</legend>
            <h3 style={{ margin: "4px 0 12px 0", color: "#1e5c1e" }}>
              Saldo Disponível: O$ 1.450,00
            </h3>
            <div style={{ display: "flex", gap: 8 }}>
              <button>Consultar Extrato</button>
              <button>Transferência (DOC/TED)</button>
            </div>
          </fieldset>
        </WindowFrame>
      )}

      {/* 5. Janela Exclusiva do Mestre: Painel de Controle */}
      {user.role === "master" && (
        <WindowFrame
          id="master"
          statusBarText={`Modo Mestre Ativo | Agindo atualmente como: ${activeProfileName}`}
        >
          <menu role="tablist">
            {FEATURES.SOCIAL_APP_ENABLED && (
              <>
                <button
                  role="tab"
                  aria-selected={masterTab === "fichas"}
                  onClick={() => setMasterTab("fichas")}
                >
                  Fichas e Personagens
                </button>
                <button
                  role="tab"
                  aria-selected={masterTab === "social"}
                  onClick={() => setMasterTab("social")}
                >
                  Rede Social
                </button>
              </>
            )}
            {FEATURES.BANK_APP_ENABLED && (
              <button
                role="tab"
                aria-selected={masterTab === "banco"}
                onClick={() => setMasterTab("banco")}
              >
                Banco Central
              </button>
            )}
            <button
              role="tab"
              aria-selected={masterTab === "ia"}
              onClick={() => setMasterTab("ia")}
            >
              Agentes de IA e AOL
            </button>
          </menu>

          <article role="tabpanel" style={{ flex: 1, overflowY: "auto", minHeight: 0 }}>
            {FEATURES.SOCIAL_APP_ENABLED && masterTab === "fichas" && (
              <div>
                <h4>Controle de Fichas e Atributos</h4>
                <p>
                  Crie novos personagens e edite em tempo real os atributos que aparecem no perfil da
                  Rede Social dos jogadores.
                </p>
                <button>Criar Novo Personagem / NPC</button>
              </div>
            )}
            {FEATURES.SOCIAL_APP_ENABLED && masterTab === "social" && (
              <div>
                <h4>Orquestrador da Rede Social (OgheaNet)</h4>
                <p>
                  Postando atualmente como: <strong>{activeProfileName}</strong> (troque no seletor
                  da Barra de Tarefas para postar como qualquer personagem).
                </p>
                <button>Criar Post no Feed como {activeProfileName}</button>
              </div>
            )}
            {FEATURES.BANK_APP_ENABLED && masterTab === "banco" && (
              <div>
                <h4>Banco Central de Oghea</h4>
                <p>Deposite recompensas, aplique multas ou transfira valores entre contas.</p>
                <button>Alterar Saldo de Jogador</button>
              </div>
            )}
            {masterTab === "ia" && <MasterNpcManager />}
          </article>
        </WindowFrame>
      )}

      {/* 6. Barra de Tarefas Inferior do Windows XP Luna */}
      <Taskbar />

      {/* 7. Discador teatral: bloqueia apps de internet até conectar */}
      {dialerOpen && <DialerDialog />}

      {/* Sons clássicos do AIM (mensagem, envio, entrada/saída e warn) */}
      <AimSoundEffects />

      {/* 8. Menu de contexto da Área de Trabalho (botão direito) */}
      {ctxMenu && (
        <DesktopContextMenu
          x={ctxMenu.x}
          y={ctxMenu.y}
          sortMode={sortMode}
          autoArrange={autoArrange}
          alignToGrid={alignToGrid}
          showIcons={showIcons}
          crtEnabled={crtEnabled}
          onSort={(mode) => updateDesktopPrefs({ sortMode: mode })}
          onToggleAutoArrange={handleToggleAutoArrange}
          onToggleAlignToGrid={handleToggleAlignToGrid}
          onToggleShowIcons={() =>
            updateDesktopPrefs({ showIcons: !showIcons })
          }
          onToggleCrt={toggleCrt}
          onRefresh={handleRefreshDesktop}
          onProperties={() => setPropsOpen(true)}
          onClose={closeCtxMenu}
        />
      )}

      {propsOpen && (
        <WallpaperProperties
          currentWallpaper={wallpaper}
          onApply={handleApplyWallpaper}
          onClose={() => setPropsOpen(false)}
        />
      )}

      <CrtOverlay />
      </div>
    </>
  );
}

export default App;
