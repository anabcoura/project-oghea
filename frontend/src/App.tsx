import { useState } from "react";
import { useSessionStore } from "./stores/useSessionStore";
import { useWindowStore } from "./stores/useWindowStore";
import { useAolStore } from "./stores/useAolStore";
import { LoginScreen } from "./components/desktop/LoginScreen";
import { WindowFrame } from "./components/desktop/WindowFrame";
import { Taskbar } from "./components/desktop/Taskbar";
import { XpIcon } from "./components/desktop/XpIcons";
import { AolMessenger } from "./apps/aol-messenger/AolMessenger";
import "./components/desktop/Desktop.css";

function App() {
  const user = useSessionStore((state) => state.currentUser);
  const actingAs = useSessionStore((state) => state.actingAs);
  const openWindow = useWindowStore((state) => state.openWindow);

  const contacts = useAolStore((state) => state.contacts);
  const toggleContactAi = useAolStore((state) => state.toggleContactAi);
  const toggleContactOnline = useAolStore((state) => state.toggleContactOnline);
  const resetWarnLevel = useAolStore((state) => state.resetWarnLevel);

  const [masterTab, setMasterTab] = useState<"fichas" | "social" | "banco" | "ia">("fichas");

  if (!user) {
    return <LoginScreen />;
  }

  const activeProfileName = actingAs ? actingAs.name : user.name;

  return (
    <div className="xp-desktop">
      {/* 1. Ícones da Área de Trabalho (42px) */}
      <div className="xp-desktop-icons">
        <button className="xp-desktop-icon" onClick={() => openWindow("social")}>
          <span className="xp-desktop-icon-glyph">
            <XpIcon name="ie6" size={42} />
          </span>
          <span className="xp-desktop-icon-label">Internet Explorer</span>
        </button>

        <button className="xp-desktop-icon" onClick={() => openWindow("aol")}>
          <span className="xp-desktop-icon-glyph">
            <XpIcon name="aol" size={44} />
          </span>
          <span className="xp-desktop-icon-label">AOL Messenger</span>
        </button>

        <button className="xp-desktop-icon" onClick={() => openWindow("bank")}>
          <span className="xp-desktop-icon-glyph">
            <XpIcon name="bank" size={42} />
          </span>
          <span className="xp-desktop-icon-label">Zakaria Bank</span>
        </button>

        {user.role === "master" && (
          <button className="xp-desktop-icon" onClick={() => openWindow("master")}>
            <span className="xp-desktop-icon-glyph">
              <XpIcon name="master" size={42} />
            </span>
            <span className="xp-desktop-icon-label">Painel do Mestre</span>
          </button>
        )}
      </div>

      {/* 2. Janela: Rede Social + Ficha Diegética no Internet Explorer 6 */}
      <WindowFrame
        id="social"
        statusBarText={`Conectado a http://www.zakarianet.com.br/perfil/${activeProfileName}`}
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
            value={`http://www.zakarianet.com.br/perfil/${activeProfileName.toLowerCase()}`}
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

      {/* 3. Janela: AOL Instant Messenger Funcional */}
      <WindowFrame id="aol" statusBarText={`AIM 5.9 - Conectado como: ${activeProfileName}`}>
        <AolMessenger />
      </WindowFrame>

      {/* 4. Janela: Zakaria Bank (Internet Banking Anos 2000) */}
      <WindowFrame id="bank" statusBarText="Ambiente Seguro SSL 128-bit - Zakaria Bank">
        <fieldset>
          <legend>Conta Corrente de {activeProfileName}</legend>
          <h3 style={{ margin: "4px 0 12px 0", color: "#1e5c1e" }}>
            Saldo Disponível: Z$ 1.450,00
          </h3>
          <div style={{ display: "flex", gap: 8 }}>
            <button>Consultar Extrato</button>
            <button>Transferência (DOC/TED)</button>
          </div>
        </fieldset>
      </WindowFrame>

      {/* 5. Janela Exclusiva do Mestre: Painel de Controle */}
      {user.role === "master" && (
        <WindowFrame
          id="master"
          statusBarText={`Modo Mestre Ativo | Agindo atualmente como: ${activeProfileName}`}
        >
          <menu role="tablist">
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
            <button
              role="tab"
              aria-selected={masterTab === "banco"}
              onClick={() => setMasterTab("banco")}
            >
              Banco Central
            </button>
            <button
              role="tab"
              aria-selected={masterTab === "ia"}
              onClick={() => setMasterTab("ia")}
            >
              Agentes de IA e AOL
            </button>
          </menu>

          <article role="tabpanel" style={{ flex: 1 }}>
            {masterTab === "fichas" && (
              <div>
                <h4>Controle de Fichas e Atributos</h4>
                <p>
                  Crie novos personagens e edite em tempo real os atributos que aparecem no perfil da
                  Rede Social dos jogadores.
                </p>
                <button>Criar Novo Personagem / NPC</button>
              </div>
            )}
            {masterTab === "social" && (
              <div>
                <h4>Orquestrador da Rede Social (ZakariaNet)</h4>
                <p>
                  Postando atualmente como: <strong>{activeProfileName}</strong> (troque no seletor
                  da Barra de Tarefas para postar como qualquer personagem).
                </p>
                <button>Criar Post no Feed como {activeProfileName}</button>
              </div>
            )}
            {masterTab === "banco" && (
              <div>
                <h4>Banco Central de Zakaria</h4>
                <p>Deposite recompensas, aplique multas ou transfira valores entre contas.</p>
                <button>Alterar Saldo de Jogador</button>
              </div>
            )}
            {masterTab === "ia" && (
              <div>
                <h4>Controle de Contas no AOL (Status Online, IA e Warn Level)</h4>
                <p>
                  Gerencie quem está Online no AOL, se os NPCs respondem via Agente de IA e
                  controle ou zere o Warn Level de qualquer conta.
                </p>
                <div style={{ display: "grid", gap: 10, marginTop: 12 }}>
                  {contacts.map((c) => (
                    <fieldset key={c.id} style={{ padding: 8 }}>
                      <legend>
                        <strong>{c.name}</strong> ({c.screenName}) — Warn Level:{" "}
                        <strong style={{ color: (c.warnLevel || 0) > 0 ? "#cc0000" : "inherit" }}>
                          {c.warnLevel || 0}%
                        </strong>
                      </legend>
                      <div style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap" }}>
                        {c.isNpc && (
                          <>
                            <div className="field-row">
                              <input
                                id={`online-${c.id}`}
                                type="checkbox"
                                checked={c.status !== "offline"}
                                onChange={() => toggleContactOnline(c.id)}
                              />
                              <label htmlFor={`online-${c.id}`}>Visível como Online</label>
                            </div>

                            <div className="field-row">
                              <input
                                id={`ai-${c.id}`}
                                type="checkbox"
                                checked={c.aiEnabled}
                                onChange={() => toggleContactAi(c.id)}
                              />
                              <label htmlFor={`ai-${c.id}`}>
                                Resposta Automática (Agente IA)
                              </label>
                            </div>
                          </>
                        )}

                        {(c.warnLevel || 0) > 0 && (
                          <button type="button" onClick={() => resetWarnLevel(c.id)}>
                            Zerar Warn Level (0%)
                          </button>
                        )}
                      </div>
                    </fieldset>
                  ))}
                </div>
              </div>
            )}
          </article>
        </WindowFrame>
      )}

      {/* 6. Barra de Tarefas Inferior do Windows XP Luna */}
      <Taskbar />
    </div>
  );
}

export default App;
