import { useState } from "react";
import {
  type UserProfile,
  XP_AVATAR_OPTIONS,
  useSessionStore,
} from "../../stores/useSessionStore";
import { XpIcon } from "./XpIcons";
import { AvatarPicker } from "../common/AvatarPicker";
import "./LoginScreen.css";

function DiscordLogoSvg() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
    </svg>
  );
}

interface LoginScreenProps {
  bootWelcome?: boolean;
  loggingOff?: boolean;
  loggingOffUserName?: string;
}

function OgosLoginBrand({ centered = false }: { centered?: boolean }) {
  return (
    <div className={`ogos-login-brand ${centered ? "centered" : ""}`}>
      <div className="xp-brand-badge">
        <XpIcon name="xp-flag" size={centered ? 42 : 48} />
      </div>
      <div className="ogos-brand-wordmark">
        <span className="ogos-brand-vendor">
          Oghea<sup>®</sup>
        </span>
        <h1 className="xp-logo-title">
          <span>OgOS</span> <sup>xp</sup>
        </h1>
      </div>
    </div>
  );
}

export function LoginScreen({
  bootWelcome = false,
  loggingOff = false,
  loggingOffUserName,
}: LoginScreenProps) {
  const accounts = useSessionStore((state) => state.accounts);
  const discordSession = useSessionStore((state) => state.discordSession);
  const discordOAuthEnabled = useSessionStore((state) => state.discordOAuthEnabled);
  const allowDevLogin = useSessionStore((state) => state.allowDevLogin);
  const authInitialized = useSessionStore((state) => state.authInitialized);
  const initAuth = useSessionStore((state) => state.initAuth);
  const startDiscordOAuth = useSessionStore((state) => state.startDiscordOAuth);
  const signInWithDiscordDev = useSessionStore(
    (state) => state.signInWithDiscordDev
  );
  const signOutDiscord = useSessionStore((state) => state.signOutDiscord);
  const login = useSessionStore((state) => state.login);
  const verifyAccountPassword = useSessionStore(
    (state) => state.verifyAccountPassword
  );
  const registerPlayerAccount = useSessionStore(
    (state) => state.registerPlayerAccount
  );

  // Etapa 1: Fluxo Discord OAuth
  const [discordFormOpen, setDiscordFormOpen] = useState(false);
  const [discordInput, setDiscordInput] = useState("");
  const [discordError, setDiscordError] = useState("");

  // Etapa 2: Conta selecionada na Tela de Boas-Vindas privada
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [passwordAttempt, setPasswordAttempt] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loadingUserName, setLoadingUserName] = useState<string | null>(null);

  // Assistente de Criação de Personagem no Windows XP
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState<1 | 2>(1);
  const [newUsername, setNewUsername] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newAvatar, setNewAvatar] = useState(XP_AVATAR_OPTIONS[0].src);
  const [wizardError, setWizardError] = useState("");

  const handleDiscordButtonClick = () => {
    if (!authInitialized) {
      return;
    }
    if (discordOAuthEnabled) {
      setDiscordError("");
      startDiscordOAuth();
      return;
    }
    if (allowDevLogin) {
      setDiscordError("");
      setDiscordFormOpen(true);
      return;
    }
    setDiscordError(
      "Servidor de autenticação indisponível no momento. Tentando reconectar..."
    );
    void initAuth();
  };

  const handleDiscordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = discordInput.trim().replace(/^@/, "");
    if (clean.length < 2) {
      setDiscordError("Digite seu nome de usuário do Discord para continuar.");
      return;
    }
    try {
      setDiscordError("");
      setSelectedUserId(null);
      setPasswordAttempt("");
      setLoginError("");
      await signInWithDiscordDev(clean);
    } catch (err) {
      setDiscordError(
        err instanceof Error ? err.message : "Erro ao autenticar com o servidor."
      );
    }
  };

  const finishLoginWithAnimation = (user: UserProfile) => {
    setLoadingUserName(user.name);
    setTimeout(() => {
      login(user);
    }, 650);
  };

  const handleCardClick = (user: UserProfile) => {
    setLoginError("");
    setPasswordAttempt("");
    const needsPassword = Boolean(user.hasPassword || user.password);
    if (!needsPassword) {
      finishLoginWithAnimation(user);
    } else {
      setSelectedUserId(user.id);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent, user: UserProfile) => {
    e.preventDefault();
    try {
      const ok = await verifyAccountPassword(user.id, passwordAttempt);
      if (!ok) {
        setLoginError("A senha digitada está incorreta. Tente novamente.");
        return;
      }
      setLoginError("");
      finishLoginWithAnimation(user);
    } catch (err) {
      setLoginError(
        err instanceof Error ? err.message : "Erro ao verificar senha."
      );
    }
  };

  const handleOpenWizard = () => {
    setWizardStep(1);
    setNewUsername("");
    setNewPassword("");
    setNewAvatar(XP_AVATAR_OPTIONS[0].src);
    setWizardError("");
    setWizardOpen(true);
  };

  const handleWizardNext = () => {
    const trimmed = newUsername.trim();
    if (trimmed.length < 2) {
      setWizardError("Digite um nome de usuário com pelo menos 2 caracteres.");
      return;
    }
    const alreadyExists = accounts.some(
      (a) => a.name.toLowerCase() === trimmed.toLowerCase()
    );
    if (alreadyExists) {
      setWizardError("Já existe uma conta de personagem com este nome no sistema.");
      return;
    }
    setWizardError("");
    setWizardStep(2);
  };

  const handleWizardFinish = async () => {
    try {
      const created = await registerPlayerAccount(
        newUsername,
        newPassword,
        newAvatar
      );
      setWizardOpen(false);
      finishLoginWithAnimation(created);
    } catch (err) {
      setWizardError(
        err instanceof Error
          ? err.message
          : "Nao foi possivel criar a conta de personagem."
      );
      setWizardStep(1);
    }
  };

  const getAvatarSrc = (user: UserProfile) => {
    if (
      user.avatar.startsWith("/xp/") ||
      user.avatar.startsWith("data:image/png;base64,") ||
      user.avatar.startsWith("https://cdn.discordapp.com/avatars/")
    ) {
      return user.avatar;
    }
    return user.role === "master"
      ? "/xp/icons/676(32x32).png"
      : "/xp/avatars/chess.png";
  };

  // =========================================================================
  // CAMADA 0A: TELA DE LOGOFF / ENCERRAMENTO DE SESSAO DO OgOS XP
  // =========================================================================
  if (loggingOff) {
    return (
      <div className="xp-login-screen">
        <div className="xp-login-topbar" />

        <div className="xp-login-center">
          <div className="xp-welcome-loading ogos-transition-stage">
            <OgosLoginBrand centered />
            <p className="ogos-logoff-status">
              Salvando suas configurações
              {loggingOffUserName ? ` (${loggingOffUserName})` : ""}...
            </p>
            <p className="xp-loading-sub">Encerrando sessão no OgOS XP...</p>
          </div>
        </div>

        <div className="xp-login-bottombar">
          <span className="ogos-footer-badge">Oghea® OgOS XP Professional</span>
        </div>
      </div>
    );
  }

  // =========================================================================
  // CAMADA 0B: TELA "BEM-VINDO" DE 5 SEGUNDOS APOS O BOOT (COM SOM DE STARTUP)
  // =========================================================================
  if (bootWelcome) {
    return (
      <div className="xp-login-screen">
        <div className="xp-login-topbar" />

        <div className="xp-login-center">
          <div className="xp-welcome-loading ogos-boot-welcome">
            <h1 className="xp-welcome-word">Bem-vindo</h1>
          </div>
        </div>

        <div className="xp-login-bottombar">
          <span className="ogos-footer-badge">Oghea® OgOS XP Professional</span>
        </div>
      </div>
    );
  }

  // =========================================================================
  // CAMADA 1: TELA DE AUTENTICACAO VIA DISCORD OAUTH
  // =========================================================================
  if (!discordSession) {
    return (
      <div className="xp-login-screen">
        <div className="xp-login-topbar" />

        <div className="xp-login-center">
          <div className="xp-login-container ogos-fade-in">
            <div className="xp-login-left">
              <OgosLoginBrand />
              <p className="xp-welcome-subtitle">
                Autentique-se com sua conta do Discord para acessar o OgOS XP
              </p>
            </div>

            <div className="xp-login-divider" />

            <div className="xp-login-right">
              <div className="xp-discord-panel">
                <div className="xp-discord-panel-header">
                  <strong>Acesso ao Computador Pessoal</strong>
                  <span>Identidade verificada pelo Discord</span>
                </div>

                {!discordFormOpen ? (
                  <>
                    <button
                      type="button"
                      className="xp-discord-btn"
                      disabled={!authInitialized}
                      onClick={handleDiscordButtonClick}
                    >
                      <DiscordLogoSvg />
                      <span>{authInitialized ? "Entrar com Discord" : "Verificando..."}</span>
                    </button>
                    {discordError && (
                      <div className="xp-password-error" style={{ marginTop: 8 }}>
                        {discordError}
                      </div>
                    )}
                  </>
                ) : (
                  <form
                    className="xp-discord-dev-form"
                    onSubmit={handleDiscordSubmit}
                  >
                    <p className="xp-discord-dev-note">
                      Modo de Desenvolvimento Local (Discord OAuth Simulado): digite
                      seu @usuario do Discord para autenticar.
                    </p>
                    <label htmlFor="discord-handle-input">
                      <strong>Usuário do Discord:</strong>
                    </label>
                    <input
                      id="discord-handle-input"
                      type="text"
                      autoFocus
                      placeholder="Ex: seu_usuario"
                      value={discordInput}
                      onChange={(e) => setDiscordInput(e.target.value)}
                    />
                    {discordError && (
                      <div className="xp-password-error">{discordError}</div>
                    )}
                    <div className="xp-discord-form-actions">
                      <button
                        type="button"
                        onClick={() => {
                          setDiscordFormOpen(false);
                          setDiscordError("");
                        }}
                      >
                        Cancelar
                      </button>
                      <button type="submit" className="xp-discord-auth-btn">
                        Autorizar e Continuar
                      </button>
                    </div>
                  </form>
                )}

                {discordOAuthEnabled && allowDevLogin && !discordFormOpen && (
                  <button
                    type="button"
                    className="xp-disconnect-btn"
                    onClick={() => setDiscordFormOpen(true)}
                  >
                    Usar login local de testes
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="xp-login-bottombar">
          <span className="xp-login-footer-hint" style={{ textAlign: "left", maxWidth: "none" }}>
            Autenticação segura via Discord OAuth 2.0 — seus personagens são privados da sua conta.
          </span>
        </div>
      </div>
    );
  }

  // =========================================================================
  // CAMADA 2: TELA DE BOAS-VINDAS PRIVADA DO WINDOWS XP (APOS DISCORD OAUTH)
  // =========================================================================
  const myAccounts = accounts.filter((acc) => {
    if (discordSession.role === "master") {
      return (
        acc.role === "master" &&
        acc.ownerDiscordId === discordSession.discordId
      );
    }
    return (
      acc.role === "player" &&
      acc.ownerDiscordId === discordSession.discordId
    );
  });

  return (
    <div className="xp-login-screen">
      <div className="xp-login-topbar" />

      <div className="xp-login-center">
        {loadingUserName ? (
          <div className="xp-welcome-loading">
            <OgosLoginBrand centered />
            <p className="ogos-logoff-status">
              Carregando suas configurações pessoais ({loadingUserName})...
            </p>
          </div>
        ) : (
          <div className="xp-login-container ogos-fade-in">
            <div className="xp-login-left">
              <OgosLoginBrand />
              <p className="xp-welcome-subtitle">
                {myAccounts.length > 0
                  ? "Para começar, clique no seu nome de usuário"
                  : "Configure o primeiro usuário do seu computador"}
              </p>
            </div>

            <div className="xp-login-divider" />

            <div className="xp-login-right">
              {myAccounts.length === 0 ? (
                <div className="xp-empty-accounts-card">
                  <div className="xp-empty-accounts-header">
                    <img
                      src="/xp/icons/676(32x32).png"
                      alt=""
                      style={{ width: 36, height: 36 }}
                    />
                    <div>
                      <strong>Primeiro acesso detectado</strong>
                      <span>
                        Conectado como @{discordSession.discordUsername}
                      </span>
                    </div>
                  </div>
                  <p>
                    Este computador ainda não possui nenhum personagem vinculado à
                    sua conta do Discord.
                  </p>
                  <button
                    type="button"
                    className="xp-setup-pc-btn"
                    onClick={handleOpenWizard}
                  >
                    Configurar Meu Computador (Criar Personagem)
                  </button>
                </div>
              ) : (
                myAccounts.map((user) => {
                  const isSelected = selectedUserId === user.id;
                  const hasPwd = Boolean(user.hasPassword || user.password);
                  return (
                    <div
                      key={user.id}
                      className={`xp-user-card-wrap ${isSelected ? "selected" : ""}`}
                    >
                      <button
                        type="button"
                        className="xp-user-card"
                        onClick={() => handleCardClick(user)}
                      >
                        <div className="xp-user-avatar">
                          <img
                            src={getAvatarSrc(user)}
                            alt={user.name}
                            className="xp-user-avatar-img"
                          />
                        </div>
                        <div className="xp-user-info">
                          <span className="xp-user-name">{user.name}</span>
                          <span className="xp-user-role">
                            {user.role === "master"
                              ? "Administrador do Sistema"
                              : hasPwd
                              ? "Protegido por senha"
                              : "Conta de Usuário"}
                          </span>
                        </div>
                      </button>

                      {isSelected && (
                        <form
                          className="xp-password-box"
                          onSubmit={(e) => handlePasswordSubmit(e, user)}
                        >
                          <label htmlFor={`pwd-${user.id}`}>Digite sua senha:</label>
                          <div className="xp-password-input-row">
                            <input
                              id={`pwd-${user.id}`}
                              type="password"
                              autoFocus
                              value={passwordAttempt}
                              onChange={(e) => setPasswordAttempt(e.target.value)}
                            />
                            <button
                              type="submit"
                              className="xp-password-go-btn"
                              title="Entrar"
                            >
                              &rarr;
                            </button>
                          </div>
                          {loginError && (
                            <div className="xp-password-error">{loginError}</div>
                          )}
                        </form>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>

      {/* Faixa Inferior Azul Escuro: Criar perfil (somente Player) + Status do Discord */}
      <div className="xp-login-bottombar">
        <div>
          {discordSession.role === "player" && (
            <button
              type="button"
              className="xp-create-account-btn"
              onClick={handleOpenWizard}
            >
              <img
                src="/xp/icons/300(32x32).png"
                alt=""
                style={{ width: 24, height: 24 }}
              />
              <span>Criar novo perfil de personagem</span>
            </button>
          )}
        </div>

        <div className="xp-discord-status-bar">
          <span>
            Discord: <strong>@{discordSession.discordUsername}</strong>
          </span>
          {discordOAuthEnabled && (
            <button
              type="button"
              className="xp-disconnect-btn"
              title="Ressincronizar nome de usuário e avatar atuais do Discord"
              onClick={startDiscordOAuth}
            >
              Atualizar Discord
            </button>
          )}
          <button
            type="button"
            className="xp-disconnect-btn"
            onClick={() => {
              setDiscordFormOpen(false);
              setDiscordInput("");
              void signOutDiscord();
            }}
          >
            Desconectar Discord
          </button>
        </div>
      </div>

      {/* Assistente de Criação de Conta do OgOS XP */}
      {wizardOpen && (
        <div className="xp-wizard-overlay">
          <div className="window xp-wizard-window">
            <div className="title-bar">
              <div className="title-bar-text">
                Assistente para Novas Contas de Usuário - OgOS XP
              </div>
              <div className="title-bar-controls">
                <button
                  aria-label="Close"
                  onClick={() => setWizardOpen(false)}
                />
              </div>
            </div>

            <div className="window-body xp-wizard-body">
              <div className="xp-wizard-banner">
                <img
                  src="/xp/icons/676(32x32).png"
                  alt=""
                  style={{ width: 36, height: 36 }}
                />
                <div>
                  <strong>
                    {wizardStep === 1
                      ? "Etapa 1 de 2: Quem vai usar este computador?"
                      : "Etapa 2 de 2: Escolha a imagem da conta e senha"}
                  </strong>
                  <p style={{ margin: "2px 0 0 0", fontSize: 11 }}>
                    {wizardStep === 1
                      ? "O OgOS XP criará uma área de trabalho exclusiva para o seu personagem."
                      : "Selecione um ícone clássico do OgOS XP e defina uma senha (opcional)."}
                  </p>
                </div>
              </div>

              {wizardStep === 1 ? (
                <div className="xp-wizard-content">
                  <div className="xp-wizard-field">
                    <label htmlFor="xp-new-name">
                      <strong>Nome da conta no computador (Nome do Personagem):</strong>
                    </label>
                    <input
                      id="xp-new-name"
                      type="text"
                      autoFocus
                      placeholder="Ex: Lucas, Mariana, Alex..."
                      value={newUsername}
                      onChange={(e) => setNewUsername(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleWizardNext();
                      }}
                    />
                  </div>
                  {wizardError && (
                    <div className="xp-wizard-error">{wizardError}</div>
                  )}
                </div>
              ) : (
                <div className="xp-wizard-content">
                  <div className="xp-wizard-field">
                    <label>
                      <strong>Escolha a imagem da tela de boas-vindas:</strong>
                    </label>
                    <AvatarPicker
                      idPrefix="wizard-avatar"
                      value={newAvatar}
                      onChange={setNewAvatar}
                    />
                  </div>

                  <div className="xp-wizard-field" style={{ marginTop: 10 }}>
                    <label htmlFor="xp-new-pwd">
                      <strong>Senha do OgOS (opcional):</strong>
                    </label>
                    <input
                      id="xp-new-pwd"
                      type="password"
                      placeholder="Deixe em branco para entrar com 1 clique"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                    />
                  </div>

                  {wizardError && (
                    <div className="xp-wizard-error">{wizardError}</div>
                  )}
                </div>
              )}

              <div className="xp-wizard-footer">
                <button type="button" onClick={() => setWizardOpen(false)}>
                  Cancelar
                </button>
                {wizardStep === 2 && (
                  <button type="button" onClick={() => setWizardStep(1)}>
                    &lt; Voltar
                  </button>
                )}
                {wizardStep === 1 ? (
                  <button type="button" onClick={handleWizardNext}>
                    Avançar &gt;
                  </button>
                ) : (
                  <button type="button" onClick={() => void handleWizardFinish()}>
                    Concluir e Entrar
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
