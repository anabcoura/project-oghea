import { useCallback, useEffect, useState } from "react";
import { useSessionStore } from "./stores/useSessionStore";
import { useWindowStore } from "./stores/useWindowStore";
import { useAolStore } from "./stores/useAolStore";
import { FEATURES } from "./config/features";
import { LoginScreen } from "./components/desktop/LoginScreen";
import { WindowFrame } from "./components/desktop/WindowFrame";
import { Taskbar } from "./components/desktop/Taskbar";
import { MasterNpcManager } from "./components/desktop/MasterPanel";
import { type XpIconName, XpIcon } from "./components/desktop/XpIcons";
import {
  DesktopContextMenu,
  type IconSortMode,
} from "./components/desktop/DesktopContextMenu";
import type { AppWindowId } from "./stores/useWindowStore";
import { AolMessenger } from "./apps/aol-messenger/AolMessenger";
import "./components/desktop/Desktop.css";

function App() {
  const user = useSessionStore((state) => state.currentUser);
  const actingAs = useSessionStore((state) => state.actingAs);
  const backendAvailable = useSessionStore((state) => state.backendAvailable);
  const initAuth = useSessionStore((state) => state.initAuth);
  const openWindow = useWindowStore((state) => state.openWindow);

  const syncFromBackend = useAolStore((state) => state.syncFromBackend);
  const connectWebSocket = useAolStore((state) => state.connectWebSocket);

  const [masterTab, setMasterTab] = useState<"fichas" | "social" | "banco" | "ia">("ia");

  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number } | null>(null);
  const [sortMode, setSortMode] = useState<IconSortMode>("type");
  const [autoArrange, setAutoArrange] = useState(true);
  const [alignToGrid, setAlignToGrid] = useState(true);
  const [showIcons, setShowIcons] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [propsOpen, setPropsOpen] = useState(false);
  const closeCtxMenu = useCallback(() => setCtxMenu(null), []);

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

  if (!user) {
    return <LoginScreen />;
  }

  const activeProfileName = actingAs ? actingAs.name : user.name;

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

  return (
    <div className="xp-desktop" onContextMenu={handleDesktopContextMenu}>
      {/* 1. Ícones da Área de Trabalho (42px) */}
      {showIcons && !refreshing && (
        <div className="xp-desktop-icons">
          {sortedDesktopIcons.map((item) => (
            <button
              key={item.id}
              className="xp-desktop-icon"
              onClick={() => openWindow(item.windowId)}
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

      {/* 7. Menu de contexto da Área de Trabalho (botão direito) */}
      {ctxMenu && (
        <DesktopContextMenu
          x={ctxMenu.x}
          y={ctxMenu.y}
          sortMode={sortMode}
          autoArrange={autoArrange}
          alignToGrid={alignToGrid}
          showIcons={showIcons}
          onSort={setSortMode}
          onToggleAutoArrange={() => setAutoArrange((v) => !v)}
          onToggleAlignToGrid={() => setAlignToGrid((v) => !v)}
          onToggleShowIcons={() => setShowIcons((v) => !v)}
          onRefresh={handleRefreshDesktop}
          onProperties={() => setPropsOpen(true)}
          onClose={closeCtxMenu}
        />
      )}

      {propsOpen && (
        <div className="xp-props-overlay" style={{ pointerEvents: "none" }}>
          <div className="window xp-props-dialog" style={{ pointerEvents: "auto" }}>
            <div className="title-bar">
              <div className="title-bar-text">Propriedades de Vídeo</div>
              <div className="title-bar-controls">
                <button aria-label="Close" onClick={() => setPropsOpen(false)} />
              </div>
            </div>
            <div className="window-body">
              <div className="xp-props-monitor">
                <div className="xp-props-monitor-screen" />
              </div>
              <p style={{ margin: "4px 0" }}>
                Plano de fundo: <strong>Bliss</strong>
              </p>
              <p style={{ margin: "4px 0" }}>
                Resolução da tela: <strong>{window.screen.width} por {window.screen.height} pixels</strong>
              </p>
              <p style={{ margin: "4px 0" }}>
                Qualidade da cor: <strong>Cor de qualidade máxima (32 bits)</strong>
              </p>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 6, marginTop: 12 }}>
                <button onClick={() => setPropsOpen(false)}>OK</button>
                <button onClick={() => setPropsOpen(false)}>Cancelar</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
