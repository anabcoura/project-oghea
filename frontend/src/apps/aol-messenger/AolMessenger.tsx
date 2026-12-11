import { useEffect, useRef, useState } from "react";
import {
  type UserProfile,
  XP_AVATAR_OPTIONS,
  useSessionStore,
} from "../../stores/useSessionStore";
import { type AolTextStyle, useAolStore } from "../../stores/useAolStore";
import { useWindowStore } from "../../stores/useWindowStore";
import { FEATURES } from "../../config/features";
import { XpSelect } from "../../components/common/XpSelect";
import { AvatarPicker } from "../../components/common/AvatarPicker";
import {
  buildSuggestedScreenName,
  normalizeScreenName,
  normalizeScreenNameInput,
  sanitizeMasterScreenName,
  SCREEN_NAME_MAX_LENGTH,
  SCREEN_NAME_MIN_LENGTH,
  validatePlayerScreenName,
} from "../../utils/screenName";
import "./AolMessenger.css";

const RETRO_FONTS = [
  { label: "Arial", value: "Arial, sans-serif" },
  { label: "Tahoma", value: "Tahoma, sans-serif" },
  { label: "Comic Sans MS", value: "Comic Sans MS, cursive, sans-serif" },
  { label: "Courier New", value: "Courier New, monospace" },
  { label: "Times New Roman", value: "Times New Roman, serif" },
  { label: "Georgia", value: "Georgia, serif" },
  { label: "Impact", value: "Impact, sans-serif" },
];

const CONNECTING_STEPS = [
  "1. Connecting to login.oscar.aol.com...",
  "2. Verifying Screen Name and Password...",
  "3. Starting Buddy List services...",
];

export function AolMessenger() {
  const currentUser = useSessionStore((state) => state.currentUser);
  const actingAs = useSessionStore((state) => state.actingAs);
  const switchPersona = useSessionStore((state) => state.switchPersona);

  const contacts = useAolStore((state) => state.contacts);
  const selectedBuddyId = useAolStore((state) => state.selectedBuddyId);
  const messages = useAolStore((state) => state.messages);
  const typingByContactId = useAolStore((state) => state.typingByContactId);
  const unreadByContactId = useAolStore((state) => state.unreadByContactId);
  const signedInContactByXpUser = useAolStore(
    (state) => state.signedInContactByXpUser
  );
  const npcWizardOpen = useAolStore((state) => state.npcWizardOpen);
  const setNpcWizardOpen = useAolStore((state) => state.setNpcWizardOpen);

  const selectBuddy = useAolStore((state) => state.selectBuddy);
  const signInAim = useAolStore((state) => state.signInAim);
  const signOutAim = useAolStore((state) => state.signOutAim);
  const registerAimAccount = useAolStore((state) => state.registerAimAccount);
  const createNpcAccount = useAolStore((state) => state.createNpcAccount);
  const addBuddyByScreenName = useAolStore((state) => state.addBuddyByScreenName);
  const removeBuddy = useAolStore((state) => state.removeBuddy);
  const sendMessage = useAolStore((state) => state.sendMessage);
  const updateContactProfile = useAolStore((state) => state.updateContactProfile);
  const warnContact = useAolStore((state) => state.warnContact);
  const decayAllWarnLevels = useAolStore((state) => state.decayAllWarnLevels);
  const toggleBlockContact = useAolStore((state) => state.toggleBlockContact);
  const clearConversation = useAolStore((state) => state.clearConversation);

  const openWindow = useWindowStore((state) => state.openWindow);

  // =========================================================================
  // Estados de Sign On / Cadastro ("Get a Screen Name") / Animacao Connecting
  // =========================================================================
  const suggestedAccount = currentUser
    ? contacts.find(
        (c) =>
          !c.isNpc &&
          (c.ownerUserId === currentUser.id ||
            c.name.toLowerCase() === currentUser.name.toLowerCase())
      )
    : undefined;

  const [signOnScreenName, setSignOnScreenName] = useState(
    suggestedAccount?.screenName || ""
  );
  const [signOnPassword, setSignOnPassword] = useState("");
  const [savePassword, setSavePassword] = useState(true);
  const [signOnError, setSignOnError] = useState("");
  const [connectingStep, setConnectingStep] = useState<number>(0);

  // Assistente "Get a Screen Name" (2 passos)
  const [registerMode, setRegisterMode] = useState(false);
  const [regStep, setRegStep] = useState<1 | 2>(1);
  const [regScreenName, setRegScreenName] = useState("");
  const [regDisplayName, setRegDisplayName] = useState(currentUser?.name || "");
  const [regPassword, setRegPassword] = useState("");
  const [regLocation, setRegLocation] = useState("Oghea");
  const [regOccupation, setRegOccupation] = useState("");
  const [regAway, setRegAway] = useState("~* Conectado no AIM pela primeira vez! *~");
  const [regBio, setRegBio] = useState("");
  const [regTextColor, setRegTextColor] = useState("#000000");
  const [regBgColor, setRegBgColor] = useState("#ffffff");
  const [regFont, setRegFont] = useState("Tahoma, sans-serif");
  const [regInitialBuddies, setRegInitialBuddies] = useState<string[]>([]);
  const [regExtraScreenName, setRegExtraScreenName] = useState("");
  const [regAvatar, setRegAvatar] = useState(XP_AVATAR_OPTIONS[1].src);
  const [regAiEnabled, setRegAiEnabled] = useState(true);
  const [regAiPrompt, setRegAiPrompt] = useState("");
  const [regError, setRegError] = useState("");

  // Sincroniza tela de primeiro acesso quando Mestre abre criacao de NPC
  const [wasNpcWizardOpen, setWasNpcWizardOpen] = useState(false);
  if (npcWizardOpen !== wasNpcWizardOpen) {
    setWasNpcWizardOpen(npcWizardOpen);
    if (npcWizardOpen) {
      setSignOnScreenName("");
      setSignOnPassword("");
      setSignOnError("");
      setRegisterMode(false);
      setRegStep(1);
      setRegError("");
    }
  }

  // Sincroniza sugestao quando troca o usuario logado no Windows XP
  const [syncedUserId, setSyncedUserId] = useState<string | null>(
    currentUser?.id ?? null
  );
  if (currentUser && currentUser.id !== syncedUserId) {
    setSyncedUserId(currentUser.id);
    setSignOnScreenName(suggestedAccount?.screenName || "");
    setSignOnPassword("");
    setSignOnError("");
    setRegisterMode(false);
    setRegDisplayName(currentUser.name);
  }

  // Estilo da mensagem sendo digitada no AIM
  const [draft, setDraft] = useState("");
  const [boldText, setBoldText] = useState(false);
  const [italicText, setItalicText] = useState(false);
  const [underlineText, setUnderlineText] = useState(false);
  const [msgTextColor, setMsgTextColor] = useState("#000000");
  const [msgBgColor, setMsgBgColor] = useState("#ffffff");
  const [useMsgBg, setUseMsgBg] = useState(false);
  const [msgFont, setMsgFont] = useState("Arial, sans-serif");
  const [buddyTab, setBuddyTab] = useState<"online" | "setup">("online");

  // List Setup: adicionar buddy por Screen Name
  const [newBuddyInput, setNewBuddyInput] = useState("");
  const [setupFeedback, setSetupFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  // Modal de Warn do AIM e Cooldown
  const [warnModalOpen, setWarnModalOpen] = useState(false);
  const [warnAnonymous, setWarnAnonymous] = useState(false);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  const [rightPanelMode, setRightPanelMode] = useState<
    "chat" | "buddy-profile" | "edit-my-profile"
  >("chat");

  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const isMaster = currentUser?.role === "master";
  const npcContacts = contacts.filter((c) => c.isNpc);
  const dynamicNpcs: UserProfile[] = npcContacts.map((c) => ({
    id: c.id,
    ownerDiscordId: currentUser?.ownerDiscordId || "master",
    name: c.name,
    avatar: c.avatar,
    role: "player",
    isNpc: true,
  }));

  const signedInAimId = currentUser
    ? signedInContactByXpUser[currentUser.id] || null
    : null;

  const signedInAimContact = signedInAimId
    ? contacts.find((c) => c.id === signedInAimId) || null
    : null;

  const activeSender = isMaster
    ? (actingAs?.isNpc && dynamicNpcs.find((n) => n.id === actingAs.id)) ||
      dynamicNpcs[0]
    : signedInAimContact;

  const myAolProfile = activeSender
    ? contacts.find((c) => c.id === activeSender.id)
    : undefined;
  const myWarnLevel = myAolProfile?.warnLevel || 0;
  const isMyAccountMuted = myWarnLevel >= 100;

  // Estados do editor de perfil / Away Message do AIM
  const [editAway, setEditAway] = useState("");
  const [editLocation, setEditLocation] = useState("");
  const [editOccupation, setEditOccupation] = useState("");
  const [editBio, setEditBio] = useState("");
  const [editAvatar, setEditAvatar] = useState("/xp/avatars/chess.png");
  const [editProfileTextColor, setEditProfileTextColor] = useState("#00ff41");
  const [editProfileBgColor, setEditProfileBgColor] = useState("#0a0a0a");
  const [editProfileFont, setEditProfileFont] = useState("Comic Sans MS, cursive, sans-serif");

  // Contatos visiveis na Buddy List:
  // - Mestre ve todos os outros contatos (todos jogadores + outros NPCs)
  // - Jogador ve apenas os contatos presentes na sua buddyIds (ou todos se buddyIds ainda vazio)
  const visibleContacts = contacts.filter((c) => {
    if (!activeSender || c.id === activeSender.id) return false;
    if (isMaster) return true;
    if (!myAolProfile?.buddyIds) return true;
    return myAolProfile.buddyIds.includes(c.id);
  });

  const onlineContacts = visibleContacts.filter((c) => c.status !== "offline");
  const offlineContacts = visibleContacts.filter((c) => c.status === "offline");

  const defaultPartner =
    (isMaster
      ? visibleContacts.find((c) => !c.isNpc)
      : visibleContacts.find((c) => c.isNpc)) || visibleContacts[0];

  const activeBuddy =
    (isMaster && selectedBuddyId === activeSender?.id
      ? defaultPartner
      : visibleContacts.find((c) => c.id === selectedBuddyId)) || defaultPartner;

  const conversationMessages = messages.filter(
    (m) =>
      activeSender &&
      activeBuddy &&
      ((m.fromId === activeSender.id && m.toId === activeBuddy.id) ||
        (m.fromId === activeBuddy.id && m.toId === activeSender.id))
  );

  const buddyHasSentMessage = conversationMessages.some(
    (m) => m.fromId === activeBuddy?.id
  );

  useEffect(() => {
    if (rightPanelMode === "chat") {
      chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [conversationMessages.length, activeBuddy?.id, activeSender?.id, rightPanelMode]);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = setInterval(() => {
      setCooldownSeconds((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldownSeconds]);

  useEffect(() => {
    const decayTimer = setInterval(() => {
      decayAllWarnLevels();
    }, 15000);
    return () => clearInterval(decayTimer);
  }, [decayAllWarnLevels]);

  if (!currentUser) return null;

  const runConnectingAnimation = (onDone: () => void) => {
    setConnectingStep(1);
    setTimeout(() => setConnectingStep(2), 250);
    setTimeout(() => setConnectingStep(3), 500);
    setTimeout(() => {
      setConnectingStep(0);
      onDone();
    }, 750);
  };

  const handleSignOnSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSignOnError("");
    if (!signOnScreenName.trim()) {
      setSignOnError("Digite o seu Screen Name.");
      return;
    }
    if (isMaster) {
      const normalized = signOnScreenName.trim().toLowerCase();
      const targetNpcContact = npcContacts.find(
        (c) =>
          c.screenName.toLowerCase() === normalized ||
          c.name.toLowerCase() === normalized
      );
      if (!targetNpcContact) {
        setSignOnError(
          "NPC nao encontrado. Clique em 'Get a Screen Name' abaixo para criar um novo NPC no AIM."
        );
        return;
      }
      runConnectingAnimation(() => {
        const foundProfile = dynamicNpcs.find((n) => n.id === targetNpcContact.id);
        if (foundProfile) switchPersona(foundProfile);
        setNpcWizardOpen(false);
      });
      return;
    }
    const normalized = normalizeScreenName(signOnScreenName);
    if (!normalized) {
      setSignOnError("Digite o seu Screen Name.");
      return;
    }
    setSignOnScreenName(normalized);
    runConnectingAnimation(() => {
      void (async () => {
        try {
          const res = await signInAim(
            currentUser.id,
            normalized,
            signOnPassword
          );
          if (!res.ok && res.error) {
            setSignOnError(res.error);
          }
        } catch (err) {
          setSignOnError(
            err instanceof Error ? err.message : "Erro ao conectar no AIM."
          );
        }
      })();
    });
  };

  const handleOpenRegistration = () => {
    setRegStep(1);
    if (isMaster) {
      setRegScreenName("");
      setRegDisplayName("");
      setRegPassword("");
      setRegAvatar(XP_AVATAR_OPTIONS[1].src);
      setRegLocation("Distrito Central - Oghea");
      setRegOccupation("Morador de Oghea");
      setRegAway("Online no AIM.");
      setRegBio("Contato registrado na rede AOL de Oghea.");
      setRegTextColor("#0d234a");
      setRegBgColor("#eef3fa");
      setRegFont("Tahoma, sans-serif");
      setRegInitialBuddies(contacts.filter((c) => !c.isNpc).map((c) => c.id));
      setRegAiEnabled(true);
      setRegAiPrompt("");
    } else {
      setRegScreenName(buildSuggestedScreenName(currentUser.name));
      setRegDisplayName(currentUser.name);
      setRegPassword("");
      setRegAvatar(currentUser.avatar || XP_AVATAR_OPTIONS[0].src);
      setRegLocation("Oghea");
      setRegOccupation("Investigador / Morador");
      setRegAway("~* Conectado no AIM pela primeira vez! *~");
      setRegBio("Ola! Acabei de criar meu perfil no AOL Instant Messenger.");
      setRegTextColor("#000000");
      setRegBgColor("#ffffff");
      setRegFont("Tahoma, sans-serif");
      setRegInitialBuddies(
        contacts
          .filter((c) => c.isNpc && c.isStarter)
          .map((c) => c.id)
      );
    }
    setRegExtraScreenName("");
    setRegError("");
    setRegisterMode(true);
  };

  const handleRegNext = () => {
    let clean: string;
    if (isMaster) {
      clean = sanitizeMasterScreenName(regScreenName);
      if (clean.length < SCREEN_NAME_MIN_LENGTH) {
        setRegError(
          `O Screen Name precisa ter pelo menos ${SCREEN_NAME_MIN_LENGTH} caracteres.`
        );
        return;
      }
      if (clean.length > 40) {
        setRegError("O Screen Name do NPC pode ter no maximo 40 caracteres.");
        return;
      }
      if (regDisplayName.trim().length < 2) {
        setRegError("Digite o Nome de Exibição do NPC (pelo menos 2 caracteres).");
        return;
      }
    } else {
      const validation = validatePlayerScreenName(regScreenName);
      if (validation.error) {
        setRegError(validation.error);
        return;
      }
      clean = validation.normalized;
    }

    const exists = contacts.some(
      (c) => c.screenName.toLowerCase() === clean.toLowerCase()
    );
    if (exists) {
      setRegError(`O Screen Name "${clean}" ja existe. Escolha outro.`);
      return;
    }

    setRegScreenName(clean);
    setRegError("");
    setRegStep(2);
  };

  const handleRegFinish = () => {
    const buddyListIds = [...regInitialBuddies];
    if (regExtraScreenName.trim()) {
      const extra = contacts.find(
        (c) =>
          c.screenName.toLowerCase() === regExtraScreenName.trim().toLowerCase()
      );
      if (extra && !buddyListIds.includes(extra.id)) {
        buddyListIds.push(extra.id);
      }
    }

    runConnectingAnimation(() => {
      void (async () => {
        try {
          if (isMaster) {
            const res = await createNpcAccount({
              name: regDisplayName.trim() || regScreenName.trim(),
              screenName: regScreenName,
              avatar: regAvatar,
              location: regLocation,
              occupation: regOccupation,
              awayMessage: regAway,
              bio: regBio,
              profileStyle: {
                textColor: regTextColor,
                bgColor: regBgColor,
                fontFamily: regFont,
              },
              initialBuddyIds: buddyListIds,
              aiEnabled: regAiEnabled,
              aiSystemPrompt: regAiPrompt,
            });
            if (!res.ok && res.error) {
              setRegError(res.error);
            } else {
              setRegisterMode(false);
              setNpcWizardOpen(false);
              setBuddyTab("online");
              setRightPanelMode("chat");
            }
            return;
          }

          const res = await registerAimAccount({
            ownerUserId: currentUser.id,
            name: regDisplayName,
            screenName: regScreenName,
            password: regPassword,
            avatar: regAvatar,
            location: regLocation,
            occupation: regOccupation,
            awayMessage: regAway,
            bio: regBio,
            profileStyle: {
              textColor: regTextColor,
              bgColor: regBgColor,
              fontFamily: regFont,
            },
            initialBuddyIds: buddyListIds,
          });

          if (!res.ok && res.error) {
            setRegError(res.error);
          } else {
            setRegisterMode(false);
            setBuddyTab("online");
            setRightPanelMode("chat");
          }
        } catch (err) {
          setRegError(
            err instanceof Error ? err.message : "Erro ao criar Screen Name."
          );
        }
      })();
    });
  };

  // =========================================================================
  // GATE DE PRIMEIRA VEZ (Sign On / Connecting / Get a Screen Name — Player ou Novo NPC)
  // =========================================================================
  if ((!isMaster && !activeSender) || (isMaster && npcWizardOpen)) {
    return (
      <div className="aim5-shell">
        <nav className="aim5-menubar">
          <span className="aim5-menu-item"><u>S</u>ign On</span>
          <span className="aim5-menu-item"><u>H</u>elp</span>
          {isMaster && (
            <button
              type="button"
              className="aim5-signoff-link"
              onClick={() => {
                setRegisterMode(false);
                setNpcWizardOpen(false);
              }}
            >
              Cancelar (Voltar ao AIM)
            </button>
          )}
          <span className="aim5-menubar-user">
            {isMaster ? (
              <>Modo Mestre: <strong>Cadastro de NPC</strong></>
            ) : (
              <>Windows XP User: <strong>{currentUser.name}</strong></>
            )}
          </span>
        </nav>

        <div className="aim5-signon-screen">
          {connectingStep > 0 ? (
            <div className="aim5-signon-card">
              <div className="aim5-logo-banner" style={{ height: 64 }}>
                <img src="/xp/icons/aim-icon.svg" alt="AIM" className="aim5-running-man" />
                <div>
                  <div className="aim5-banner-brand">AIM</div>
                  <div className="aim5-banner-sub">AOL Instant Messenger 5.5</div>
                </div>
              </div>
              <div className="aim5-connecting-box">
                <p style={{ fontWeight: "bold", margin: "0 0 8px 0" }}>
                  {CONNECTING_STEPS[connectingStep - 1]}
                </p>
                <progress
                  max="100"
                  value={connectingStep * 33}
                  style={{ width: "100%" }}
                />
                <p style={{ fontSize: 10, color: "#555555", margin: "8px 0 0 0" }}>
                  Conectando ao servidor de mensagens de Oghea...
                </p>
              </div>
            </div>
          ) : registerMode ? (
            <div className="aim5-register-card">
              <div className="aim5-dialog-title">
                {isMaster
                  ? `Get a Screen Name - Novo NPC no AIM (${regStep} de 2)`
                  : `Get a Screen Name - Cadastro AIM (${regStep} de 2)`}
              </div>

              {regStep === 1 ? (
                <div className="aim5-reg-body">
                  <p style={{ margin: "0 0 8px 0" }}>
                    {isMaster ? (
                      <>
                        Configure o <strong>Screen Name</strong> e a identidade deste novo{" "}
                        <strong>NPC</strong> no AOL Messenger:
                      </>
                    ) : (
                      <>
                        Crie seu <strong>Screen Name</strong> (seu identificador único no AOL
                        Messenger para conversar com contatos e jogadores):
                      </>
                    )}
                  </p>

                  <div className="aim5-form-group">
                    <label htmlFor="reg-sn">
                      <strong>Screen Name desejado:</strong>
                    </label>
                    <input
                      id="reg-sn"
                      type="text"
                      autoFocus
                      placeholder={isMaster ? "Ex: delegado_mendes04" : "Ex: lucas_oghea04"}
                      value={regScreenName}
                      maxLength={isMaster ? 40 : SCREEN_NAME_MAX_LENGTH}
                      onChange={(e) =>
                        setRegScreenName(
                          isMaster
                            ? e.target.value
                            : normalizeScreenNameInput(e.target.value)
                        )
                      }
                    />
                    <span style={{ fontSize: 10, color: "#555555" }}>
                      {isMaster
                        ? "Formato livre para NPCs (3 a 40 caracteres)."
                        : "3 a 20 caracteres: letras minusculas sem acento, numeros e _ (underline)."}
                    </span>
                  </div>

                  <div style={{ display: "flex", gap: 8 }}>
                    <div className="aim5-form-group" style={{ flex: 1 }}>
                      <label htmlFor="reg-name">
                        {isMaster ? "Nome do NPC:" : "Nome de Exibição:"}
                      </label>
                      <input
                        id="reg-name"
                        type="text"
                        placeholder={isMaster ? "Ex: Delegado Mendes" : ""}
                        value={regDisplayName}
                        onChange={(e) => setRegDisplayName(e.target.value)}
                      />
                    </div>
                    {isMaster ? (
                      <div className="aim5-form-group" style={{ flex: 1 }}>
                        <label htmlFor="reg-avatar-select">Ícone / Avatar:</label>
                        <span style={{ fontSize: 10, color: "#555555" }}>
                          A imagem do NPC é escolhida no passo 2.
                        </span>
                      </div>
                    ) : (
                      <div className="aim5-form-group" style={{ flex: 1 }}>
                        <label htmlFor="reg-pwd">Senha do AIM (opcional):</label>
                        <input
                          id="reg-pwd"
                          type="password"
                          value={regPassword}
                          onChange={(e) => setRegPassword(e.target.value)}
                        />
                      </div>
                    )}
                  </div>

                  <div style={{ display: "flex", gap: 8 }}>
                    <div className="aim5-form-group" style={{ flex: 1 }}>
                      <label htmlFor="reg-loc">Localização:</label>
                      <input
                        id="reg-loc"
                        type="text"
                        value={regLocation}
                        onChange={(e) => setRegLocation(e.target.value)}
                      />
                    </div>
                    <div className="aim5-form-group" style={{ flex: 1 }}>
                      <label htmlFor="reg-occ">Ocupação:</label>
                      <input
                        id="reg-occ"
                        type="text"
                        value={regOccupation}
                        onChange={(e) => setRegOccupation(e.target.value)}
                      />
                    </div>
                  </div>

                  {regError && <div className="aim5-error-box">{regError}</div>}

                  <div className="aim5-dialog-buttons" style={{ marginTop: 6 }}>
                    <button type="button" onClick={() => setRegisterMode(false)}>
                      Voltar ao Sign On
                    </button>
                    <button type="button" onClick={handleRegNext}>
                      Avançar &gt;
                    </button>
                  </div>
                </div>
              ) : (
                <div className="aim5-reg-body">
                  <div className="aim5-style-customizer-bar">
                    <div className="aim5-color-picker-item">
                      <label htmlFor="reg-fg">Cor da Letra:</label>
                      <input
                        id="reg-fg"
                        type="color"
                        value={regTextColor}
                        onChange={(e) => setRegTextColor(e.target.value)}
                      />
                    </div>
                    <div className="aim5-color-picker-item">
                      <label htmlFor="reg-bg">Cor do Fundo:</label>
                      <input
                        id="reg-bg"
                        type="color"
                        value={regBgColor}
                        onChange={(e) => setRegBgColor(e.target.value)}
                      />
                    </div>
                    <div className="aim5-color-picker-item">
                      <label htmlFor="reg-font">Fonte:</label>
                      <XpSelect
                        id="reg-font"
                        value={regFont}
                        options={RETRO_FONTS}
                        onChange={setRegFont}
                        style={{ width: 130 }}
                      />
                    </div>
                  </div>

                  <div className="aim5-form-group">
                    <label>Foto de perfil / Avatar:</label>
                    <AvatarPicker
                      idPrefix="reg-avatar"
                      value={regAvatar}
                      onChange={setRegAvatar}
                    />
                  </div>

                  <div className="aim5-form-group">
                    <label htmlFor="reg-away">Recado Inicial (Away Message):</label>
                    <input
                      id="reg-away"
                      type="text"
                      value={regAway}
                      onChange={(e) => setRegAway(e.target.value)}
                      style={{
                        color: regTextColor,
                        backgroundColor: regBgColor,
                        fontFamily: regFont,
                        padding: "4px 6px",
                      }}
                    />
                  </div>

                  <div className="aim5-form-group">
                    <label htmlFor="reg-bio">Perfil Pessoal (Bio):</label>
                    <textarea
                      id="reg-bio"
                      rows={2}
                      value={regBio}
                      onChange={(e) => setRegBio(e.target.value)}
                      style={{
                        color: regTextColor,
                        backgroundColor: regBgColor,
                        fontFamily: regFont,
                        padding: 6,
                      }}
                    />
                  </div>

                  {isMaster && (
                    <fieldset style={{ padding: "6px 8px", margin: "0 0 6px 0" }}>
                      <legend>Comportamento de IA do NPC</legend>
                      <div className="field-row" style={{ marginBottom: 4 }}>
                        <input
                          id="reg-npc-ai-enabled"
                          type="checkbox"
                          checked={regAiEnabled}
                          onChange={(e) => setRegAiEnabled(e.target.checked)}
                        />
                        <label htmlFor="reg-npc-ai-enabled">
                          Responder automaticamente com Agente de IA
                        </label>
                      </div>
                      <div className="aim5-form-group" style={{ margin: 0 }}>
                        <label htmlFor="reg-npc-ai-prompt">
                          Personalidade / Instruções da IA (opcional — editável depois no Painel do Mestre):
                        </label>
                        <textarea
                          id="reg-npc-ai-prompt"
                          rows={2}
                          placeholder="Ex: Você é o porteiro noturno do Armazém 7 em 2004. Fala baixo, tem medo do chefe e só confia em quem citar o código da entrega..."
                          value={regAiPrompt}
                          onChange={(e) => setRegAiPrompt(e.target.value)}
                        />
                      </div>
                    </fieldset>
                  )}

                  <fieldset style={{ padding: "6px 8px", margin: 0 }}>
                    <legend>
                      {isMaster
                        ? "Visibilidade Inicial (quem já recebe este NPC na Buddy List)"
                        : "Contatos Iniciais na Buddy List"}
                    </legend>
                    <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
                      {contacts
                        .filter((c) => c.id !== currentUser.id)
                        .map((c) => {
                          const checked = regInitialBuddies.includes(c.id);
                          return (
                            <div key={c.id} className="field-row">
                              <input
                                id={`init-buddy-${c.id}`}
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setRegInitialBuddies((prev) =>
                                    checked
                                      ? prev.filter((id) => id !== c.id)
                                      : [...prev, c.id]
                                  )
                                }
                              />
                              <label htmlFor={`init-buddy-${c.id}`}>
                                {c.name} ({c.screenName})
                              </label>
                            </div>
                          );
                        })}
                    </div>
                    <div style={{ display: "flex", gap: 6, marginTop: 6, alignItems: "center" }}>
                      <label htmlFor="reg-extra-sn">Outro Screen Name:</label>
                      <input
                        id="reg-extra-sn"
                        type="text"
                        placeholder="Opcional"
                        value={regExtraScreenName}
                        onChange={(e) => setRegExtraScreenName(e.target.value)}
                        style={{ flex: 1 }}
                      />
                    </div>
                  </fieldset>

                  {regError && <div className="aim5-error-box">{regError}</div>}

                  <div className="aim5-dialog-buttons" style={{ marginTop: 4 }}>
                    <button type="button" onClick={() => setRegStep(1)}>
                      &lt; Voltar
                    </button>
                    <button type="button" onClick={handleRegFinish}>
                      Create Screen Name &amp; Sign On
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <form className="aim5-signon-card" onSubmit={handleSignOnSubmit}>
              <div className="aim5-logo-banner" style={{ height: 68 }}>
                <img src="/xp/icons/aim-icon.svg" alt="AIM" className="aim5-running-man" />
                <div>
                  <div className="aim5-banner-brand">AIM</div>
                  <div className="aim5-banner-sub">AOL Instant Messenger 5.5</div>
                </div>
              </div>

              <div className="aim5-signon-body">
                {isMaster ? (
                  <div className="aim5-ftue-callout">
                    Criando um novo <strong>NPC</strong> no AIM! Clique em{" "}
                    <strong>Get a Screen Name</strong> abaixo para registrar a conta do NPC como um
                    primeiro usuário (ou digite o Screen Name de um NPC existente para assumi-lo).
                  </div>
                ) : (
                  !suggestedAccount && (
                    <div className="aim5-ftue-callout">
                      Primeira vez usando o AIM na conta <strong>{currentUser.name}</strong>? Clique
                      em <strong>Get a Screen Name</strong> abaixo para criar seu usuário no AOL!
                    </div>
                  )
                )}

                <div className="aim5-form-group">
                  <label htmlFor="aim-signon-sn">
                    <strong>Screen Name:</strong>
                  </label>
                  <input
                    id="aim-signon-sn"
                    type="text"
                    placeholder="Ex: teste_xp2004"
                    value={signOnScreenName}
                    onChange={(e) => setSignOnScreenName(e.target.value)}
                  />
                  {!isMaster && (
                    <span style={{ fontSize: 10, color: "#555555" }}>
                      Acentos e maiusculas sao convertidos automaticamente.
                    </span>
                  )}
                </div>

                <div className="aim5-form-group">
                  <label htmlFor="aim-signon-pwd">
                    <strong>Password:</strong>
                  </label>
                  <input
                    id="aim-signon-pwd"
                    type="password"
                    placeholder="(vazio se nao tiver senha)"
                    value={signOnPassword}
                    onChange={(e) => setSignOnPassword(e.target.value)}
                  />
                </div>

                <div className="field-row">
                  <input
                    id="aim-save-pwd"
                    type="checkbox"
                    checked={savePassword}
                    onChange={(e) => setSavePassword(e.target.checked)}
                  />
                  <label htmlFor="aim-save-pwd">Save password</label>
                </div>

                {signOnError && <div className="aim5-error-box">{signOnError}</div>}

                <div className="aim5-signon-actions">
                  <button
                    type="button"
                    className="aim5-get-sn-btn"
                    onClick={handleOpenRegistration}
                  >
                    Get a Screen Name
                  </button>

                  <button type="submit" className="aim5-signon-submit-btn">
                    <img src="/xp/icons/aim-icon.svg" alt="" style={{ width: 16, height: 16 }} />
                    <span>Sign On</span>
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // APLICATIVO PRINCIPAL DO AIM (BUDDY LIST + INSTANT MESSAGE)
  // =========================================================================
  if (!activeSender) return null;

  const handleOpenEditMyProfile = () => {
    if (myAolProfile) {
      setEditAway(myAolProfile.awayMessage || "");
      setEditLocation(myAolProfile.location || "");
      setEditOccupation(myAolProfile.occupation || "");
      setEditBio(myAolProfile.bio || "");
      setEditAvatar(myAolProfile.avatar || "/xp/avatars/chess.png");
      setEditProfileTextColor(myAolProfile.profileStyle?.textColor || "#000000");
      setEditProfileBgColor(myAolProfile.profileStyle?.bgColor || "#ffffff");
      setEditProfileFont(myAolProfile.profileStyle?.fontFamily || "Arial, sans-serif");
    }
    setRightPanelMode("edit-my-profile");
  };

  const handleSaveMyProfile = () => {
    if (!myAolProfile) return;
    updateContactProfile(myAolProfile.id, {
      avatar: editAvatar,
      awayMessage: editAway,
      location: editLocation,
      occupation: editOccupation,
      bio: editBio,
      profileStyle: {
        textColor: editProfileTextColor,
        bgColor: editProfileBgColor,
        fontFamily: editProfileFont,
      },
    });
    setRightPanelMode("chat");
  };

  const handleAddBuddy = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await addBuddyByScreenName(activeSender.id, newBuddyInput);
      if (res.ok) {
        setSetupFeedback({ type: "ok", text: `Adicionado: ${res.addedName}` });
        setNewBuddyInput("");
      } else {
        setSetupFeedback({
          type: "err",
          text: res.error || "Erro ao adicionar contato.",
        });
      }
    } catch (err) {
      setSetupFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Erro ao adicionar contato.",
      });
    }
  };

  const handleSend = () => {
    if (!activeBuddy || !draft.trim() || isMyAccountMuted || cooldownSeconds > 0) return;

    const messageStyle: AolTextStyle = {
      textColor: msgTextColor,
      bgColor: useMsgBg ? msgBgColor : "transparent",
      fontFamily: msgFont,
      bold: boldText,
      italic: italicText,
      underline: underlineText,
    };

    sendMessage(
      activeSender.id,
      activeSender.name,
      activeBuddy.id,
      draft,
      isMaster,
      messageStyle
    );
    setDraft("");

    if (myWarnLevel >= 30 && myWarnLevel < 100) {
      const delaySec = Math.ceil(myWarnLevel / 15);
      setCooldownSeconds(delaySec);
    }
  };

  const handleConfirmWarn = () => {
    if (!activeBuddy) return;
    warnContact(activeSender.id, activeSender.name, activeBuddy.id, warnAnonymous);
    setWarnModalOpen(false);
    setWarnAnonymous(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const isBuddyTyping = activeBuddy ? Boolean(typingByContactId[activeBuddy.id]) : false;

  const buddyProfileStyle = activeBuddy?.profileStyle || {
    textColor: "#000000",
    bgColor: "#ffffff",
    fontFamily: "Arial, sans-serif",
  };

  return (
    <div className="aim5-shell">
      <nav className="aim5-menubar">
        <span className="aim5-menu-item"><u>M</u>y AIM</span>
        <span className="aim5-menu-item"><u>P</u>eople</span>
        <span className="aim5-menu-item"><u>I</u>nsert</span>
        <span className="aim5-menu-item"><u>H</u>elp</span>
        {!isMaster && (
          <button
            type="button"
            className="aim5-signoff-link"
            onClick={() => signOutAim(currentUser.id)}
            title="Sair desta conta AIM para entrar ou criar outro Screen Name"
          >
            Sign Off
          </button>
        )}
        <span className="aim5-menubar-user">
          <strong>{myAolProfile?.screenName || activeSender.name}</strong>{" "}
          <span
            style={{
              color: myWarnLevel > 0 ? "#cc0000" : "#444444",
              fontWeight: myWarnLevel > 0 ? "bold" : "normal",
            }}
          >
            (My Warn: {myWarnLevel}%)
          </span>
        </span>
      </nav>

      {warnModalOpen && activeBuddy && (
        <div className="aim5-warn-modal-overlay">
          <div className="window aim5-warn-dialog">
            <div className="title-bar">
              <div className="title-bar-text">AIM Warning Confirmation</div>
              <div className="title-bar-controls">
                <button aria-label="Close" onClick={() => setWarnModalOpen(false)} />
              </div>
            </div>
            <div className="window-body aim5-warn-dialog-body">
              <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                <img
                  src="/xp/icons/897(32x32).png"
                  alt=""
                  style={{ width: 32, height: 32 }}
                />
                <div>
                  <p style={{ margin: "0 0 6px 0" }}>
                    You are about to warn <strong>{activeBuddy.screenName}</strong> (
                    {activeBuddy.name}).
                  </p>
                  <p style={{ margin: 0, fontSize: 10, color: "#444444" }}>
                    Warning this user will increase their Warning Level and limit how fast
                    they can send Instant Messages.
                  </p>
                </div>
              </div>

              <div className="field-row" style={{ marginTop: 10 }}>
                <input
                  id="aim-warn-anon"
                  type="checkbox"
                  checked={warnAnonymous}
                  onChange={(e) => setWarnAnonymous(e.target.checked)}
                />
                <label htmlFor="aim-warn-anon">
                  Warn anonymously (+5% instead of +20%, hides your name)
                </label>
              </div>

              <div
                style={{
                  display: "flex",
                  justifyContent: "flex-end",
                  gap: 6,
                  marginTop: 12,
                }}
              >
                <button type="button" onClick={() => setWarnModalOpen(false)}>
                  Cancel
                </button>
                <button type="button" onClick={handleConfirmWarn}>
                  Warn ({warnAnonymous ? "+5%" : "+20%"})
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="aim5-workspace">
        <aside className="aim5-buddylist-pane">
          <div className="aim5-logo-banner">
            <img src="/xp/icons/aim-icon.svg" alt="AIM" className="aim5-running-man" />
            <div className="aim5-banner-text">
              <div className="aim5-banner-brand">AIM</div>
              <div className="aim5-banner-sub">AOL Instant Messenger</div>
            </div>
          </div>

          {isMaster && (
            <div className="aim5-master-bar" style={{ gap: 4 }}>
              <label htmlFor="aim-npc-select">NPC:</label>
              <XpSelect
                id="aim-npc-select"
                value={activeSender.id}
                style={{ flex: 1, minWidth: 0 }}
                options={dynamicNpcs.map((npc) => ({
                  value: npc.id,
                  label: npc.name,
                }))}
                onChange={(npcId) => {
                  const npc = dynamicNpcs.find((n) => n.id === npcId);
                  if (npc) {
                    switchPersona(npc);
                    const playerContact = contacts.find((c) => !c.isNpc);
                    if (playerContact) selectBuddy(playerContact.id);
                    setRightPanelMode("chat");
                  }
                }}
              />
              <button
                type="button"
                onClick={() => setNpcWizardOpen(true)}
                title="Criar novo NPC usando a tela de primeiro acesso do AIM"
                style={{ minWidth: "unset", padding: "1px 6px", fontWeight: "bold" }}
              >
                + NPC
              </button>
            </div>
          )}

          <div className="aim5-buddy-tabs">
            <button
              type="button"
              className={`aim5-tab-btn ${buddyTab === "online" ? "active" : ""}`}
              onClick={() => setBuddyTab("online")}
            >
              Online
            </button>
            <button
              type="button"
              className={`aim5-tab-btn ${buddyTab === "setup" ? "active" : ""}`}
              onClick={() => {
                setSetupFeedback(null);
                setBuddyTab("setup");
              }}
            >
              List Setup
            </button>
          </div>

          {buddyTab === "online" ? (
            <div className="aim5-buddy-listbox">
              <div className="aim5-group-header">
                <span>
                  ▼ Buddies ({onlineContacts.length}/{visibleContacts.length})
                </span>
              </div>
              <ul className="aim5-group-list">
                {onlineContacts.map((buddy) => {
                  const isSelected = activeBuddy?.id === buddy.id;
                  const unread = unreadByContactId[buddy.id] || 0;
                  const wLevel = buddy.warnLevel || 0;
                  return (
                    <li
                      key={buddy.id}
                      className={`aim5-buddy-row ${isSelected ? "selected" : ""}`}
                      onClick={() => {
                        selectBuddy(buddy.id);
                        if (rightPanelMode === "edit-my-profile") {
                          setRightPanelMode("chat");
                        }
                      }}
                    >
                      <img src="/xp/icons/aim-icon.svg" alt="" className="aim5-mini-runner" />
                      <span className="aim5-buddy-label">
                        {buddy.name}
                        {wLevel > 0 && (
                          <span
                            className="aim5-buddy-warn-tag"
                            style={{ color: isSelected ? "#ffdddd" : "#cc0000" }}
                          >
                            {" "}
                            ({wLevel}%)
                          </span>
                        )}
                      </span>
                      {unread > 0 && <span className="aim5-unread-pill">{unread}</span>}
                    </li>
                  );
                })}
              </ul>

              <div className="aim5-group-header" style={{ marginTop: 8 }}>
                <span>
                  ▼ Offline ({offlineContacts.length}/{visibleContacts.length})
                </span>
              </div>
              <ul className="aim5-group-list">
                {offlineContacts.map((buddy) => {
                  const isSelected = activeBuddy?.id === buddy.id;
                  const wLevel = buddy.warnLevel || 0;
                  return (
                    <li
                      key={buddy.id}
                      className={`aim5-buddy-row offline ${isSelected ? "selected" : ""}`}
                      onClick={() => {
                        selectBuddy(buddy.id);
                        if (rightPanelMode === "edit-my-profile") {
                          setRightPanelMode("chat");
                        }
                      }}
                    >
                      <img
                        src="/xp/icons/aim-icon.svg"
                        alt=""
                        className="aim5-mini-runner grayscale"
                      />
                      <span className="aim5-buddy-label">
                        {buddy.name}
                        {wLevel > 0 && ` (${wLevel}%)`}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : (
            <div className="aim5-buddy-listbox aim5-setup-box">
              <form className="aim5-add-buddy-form" onSubmit={handleAddBuddy}>
                <label htmlFor="aim-add-buddy-input">
                  <strong>Add a Buddy (Screen Name):</strong>
                </label>
                <div style={{ display: "flex", gap: 4 }}>
                  <input
                    id="aim-add-buddy-input"
                    type="text"
                    placeholder="Ex: helena_antiguidades"
                    value={newBuddyInput}
                    onChange={(e) => setNewBuddyInput(e.target.value)}
                    style={{ flex: 1, minWidth: 0 }}
                  />
                  <button type="submit" style={{ minWidth: "unset", padding: "2px 8px" }}>
                    Add
                  </button>
                </div>
              </form>

              {setupFeedback && (
                <div
                  className={
                    setupFeedback.type === "ok"
                      ? "aim5-setup-msg-ok"
                      : "aim5-setup-msg-err"
                  }
                >
                  {setupFeedback.text}
                </div>
              )}

              <div className="aim5-group-header" style={{ marginTop: 8 }}>
                <span>Contatos na Lista ({visibleContacts.length}):</span>
              </div>
              <ul className="aim5-setup-list">
                {visibleContacts.map((buddy) => (
                  <li key={buddy.id} className="aim5-setup-item">
                    <span className="aim5-buddy-label" title={buddy.screenName}>
                      {buddy.name} <small>({buddy.screenName})</small>
                    </span>
                    {!isMaster && (
                      <button
                        type="button"
                        className="aim5-remove-buddy-btn"
                        onClick={() => removeBuddy(activeSender.id, buddy.id)}
                        title="Remover da Buddy List"
                      >
                        x
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="aim5-dock-bar">
            <button
              type="button"
              className={`aim5-dock-btn ${rightPanelMode === "chat" ? "pressed" : ""}`}
              onClick={() => setRightPanelMode("chat")}
              title="Abrir Janela de Instant Message"
            >
              <img src="/xp/icons/aim-icon.svg" alt="" className="aim5-dock-icon" />
              <span>IM</span>
            </button>

            <button
              type="button"
              className={`aim5-dock-btn ${rightPanelMode === "buddy-profile" ? "pressed" : ""}`}
              onClick={() =>
                setRightPanelMode((m) => (m === "buddy-profile" ? "chat" : "buddy-profile"))
              }
              title="Ver Perfil AIM do Contato (Get Buddy Info)"
            >
              <img src="/xp/icons/747(32x32).png" alt="" className="aim5-dock-icon" />
              <span>Get Info</span>
            </button>

            <button
              type="button"
              className={`aim5-dock-btn ${rightPanelMode === "edit-my-profile" ? "pressed" : ""}`}
              onClick={handleOpenEditMyProfile}
              title="Editar Meu Perfil e Away Message"
            >
              <img src="/xp/icons/327(32x32).png" alt="" className="aim5-dock-icon" />
              <span>My Profile</span>
            </button>
          </div>
        </aside>

        <section className="aim5-im-pane">
          {rightPanelMode === "edit-my-profile" && myAolProfile ? (
            <div className="aim5-info-dialog">
              <div className="aim5-dialog-title">
                Edit AIM Profile &amp; Away Message - {myAolProfile.screenName}
              </div>

              <div className="aim5-style-customizer-bar">
                <div className="aim5-color-picker-item">
                  <label htmlFor="prof-text-color">Text Color:</label>
                  <input
                    id="prof-text-color"
                    type="color"
                    value={editProfileTextColor}
                    onChange={(e) => setEditProfileTextColor(e.target.value)}
                  />
                </div>

                <div className="aim5-color-picker-item">
                  <label htmlFor="prof-bg-color">Background:</label>
                  <input
                    id="prof-bg-color"
                    type="color"
                    value={editProfileBgColor}
                    onChange={(e) => setEditProfileBgColor(e.target.value)}
                  />
                </div>

                <div className="aim5-color-picker-item">
                  <label htmlFor="prof-font">Font:</label>
                  <XpSelect
                    id="prof-font"
                    value={editProfileFont}
                    options={RETRO_FONTS}
                    onChange={setEditProfileFont}
                    style={{ width: 130 }}
                  />
                </div>
              </div>

              <div className="aim5-preset-row">
                <span>Presets:</span>
                <button
                  type="button"
                  onClick={() => {
                    setEditProfileTextColor("#00ff41");
                    setEditProfileBgColor("#000000");
                    setEditProfileFont("Courier New, monospace");
                  }}
                >
                  Matrix Green
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditProfileTextColor("#ff2a85");
                    setEditProfileBgColor("#140718");
                    setEditProfileFont("Comic Sans MS, cursive, sans-serif");
                  }}
                >
                  2004 Neon Pink
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditProfileTextColor("#ffff00");
                    setEditProfileBgColor("#000080");
                    setEditProfileFont("Tahoma, sans-serif");
                  }}
                >
                  AOL Classic Blue
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditProfileTextColor("#000000");
                    setEditProfileBgColor("#ffffff");
                    setEditProfileFont("Arial, sans-serif");
                  }}
                >
                  Default White
                </button>
              </div>

              <div className="aim5-profile-form">
                <div className="aim5-form-group">
                  <label>Foto de perfil / Avatar:</label>
                  <AvatarPicker
                    idPrefix="prof-avatar"
                    value={editAvatar}
                    onChange={setEditAvatar}
                  />
                </div>

                <div className="aim5-form-group">
                  <label htmlFor="aim-edit-away">Away Message / Status Line:</label>
                  <input
                    id="aim-edit-away"
                    type="text"
                    value={editAway}
                    onChange={(e) => setEditAway(e.target.value)}
                    style={{
                      color: editProfileTextColor,
                      backgroundColor: editProfileBgColor,
                      fontFamily: editProfileFont,
                      padding: "4px 6px",
                    }}
                  />
                </div>

                <div style={{ display: "flex", gap: 8 }}>
                  <div className="aim5-form-group" style={{ flex: 1 }}>
                    <label htmlFor="aim-edit-loc">Location:</label>
                    <input
                      id="aim-edit-loc"
                      type="text"
                      value={editLocation}
                      onChange={(e) => setEditLocation(e.target.value)}
                    />
                  </div>
                  <div className="aim5-form-group" style={{ flex: 1 }}>
                    <label htmlFor="aim-edit-occ">Occupation:</label>
                    <input
                      id="aim-edit-occ"
                      type="text"
                      value={editOccupation}
                      onChange={(e) => setEditOccupation(e.target.value)}
                    />
                  </div>
                </div>

                <div className="aim5-form-group" style={{ flex: 1 }}>
                  <label htmlFor="aim-edit-bio">Personal Profile (HTML / Bio Box):</label>
                  <textarea
                    id="aim-edit-bio"
                    rows={4}
                    value={editBio}
                    onChange={(e) => setEditBio(e.target.value)}
                    style={{
                      color: editProfileTextColor,
                      backgroundColor: editProfileBgColor,
                      fontFamily: editProfileFont,
                      padding: 8,
                      flex: 1,
                    }}
                  />
                </div>

                <div className="aim5-dialog-buttons">
                  <button type="button" onClick={() => setRightPanelMode("chat")}>
                    Cancel
                  </button>
                  <button type="button" onClick={handleSaveMyProfile}>
                    Save Profile
                  </button>
                </div>
              </div>
            </div>
          ) : rightPanelMode === "buddy-profile" && activeBuddy ? (
            <div className="aim5-info-dialog">
              <div className="aim5-dialog-title">
                Buddy Info: {activeBuddy.screenName} ({activeBuddy.name})
              </div>

              <div className="aim5-buddyinfo-top">
                <img
                  src={activeBuddy.avatar}
                  alt={activeBuddy.name}
                  className="aim5-buddyinfo-icon"
                />
                <table className="aim5-buddyinfo-table">
                  <tbody>
                    <tr>
                      <td className="aim5-td-label">Screen Name:</td>
                      <td>
                        <strong>{activeBuddy.screenName}</strong> ({activeBuddy.name})
                      </td>
                    </tr>
                    <tr>
                      <td className="aim5-td-label">Status:</td>
                      <td>
                        {activeBuddy.status === "offline"
                          ? "Offline"
                          : `Online (Warn Level: ${activeBuddy.warnLevel || 0}%)`}
                      </td>
                    </tr>
                    <tr>
                      <td className="aim5-td-label">Member Since:</td>
                      <td>{activeBuddy.memberSince}</td>
                    </tr>
                    <tr>
                      <td className="aim5-td-label">Location:</td>
                      <td>{activeBuddy.location}</td>
                    </tr>
                    <tr>
                      <td className="aim5-td-label">Occupation:</td>
                      <td>{activeBuddy.occupation}</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="aim5-html-profile-label">Away Message &amp; Personal Profile:</div>
              <div
                className="aim5-html-profile-box"
                style={{
                  backgroundColor: buddyProfileStyle.bgColor,
                  color: buddyProfileStyle.textColor,
                  fontFamily: buddyProfileStyle.fontFamily,
                }}
              >
                <div
                  style={{
                    borderBottom: `1px dashed ${buddyProfileStyle.textColor}`,
                    paddingBottom: 6,
                    marginBottom: 8,
                  }}
                >
                  <strong>Away Message:</strong> {activeBuddy.awayMessage}
                </div>
                <div>{activeBuddy.bio}</div>
              </div>

              <div className="aim5-dialog-buttons">
                {FEATURES.SOCIAL_APP_ENABLED && (
                  <button type="button" onClick={() => openWindow("social")}>
                    OgheaNet Profile (IE6)
                  </button>
                )}
                <button type="button" onClick={() => setRightPanelMode("chat")}>
                  Return to IM
                </button>
              </div>
            </div>
          ) : activeBuddy ? (
            <>
              <div className="aim5-im-topstrip">
                <div className="aim5-im-partner">
                  <img src="/xp/icons/aim-icon.svg" alt="" style={{ width: 16, height: 16 }} />
                  <span>
                    <strong>{activeBuddy.name}</strong> ({activeBuddy.screenName}) - Warn Level:{" "}
                    <strong
                      style={{
                        color: (activeBuddy.warnLevel || 0) > 0 ? "#cc0000" : "inherit",
                      }}
                    >
                      {activeBuddy.warnLevel || 0}%
                    </strong>
                    {(activeBuddy.warnLevel || 0) >= 100 && (
                      <strong style={{ color: "#cc0000", marginLeft: 6 }}>[SILENCED]</strong>
                    )}
                    {activeBuddy.blocked && (
                      <strong style={{ color: "#cc0000", marginLeft: 6 }}>[BLOCKED]</strong>
                    )}
                  </span>
                </div>
                {activeBuddy.awayMessage && (
                  <div
                    className="aim5-away-banner"
                    style={{
                      backgroundColor: buddyProfileStyle.bgColor,
                      color: buddyProfileStyle.textColor,
                      fontFamily: buddyProfileStyle.fontFamily,
                    }}
                  >
                    <strong>Auto-Response:</strong> {activeBuddy.awayMessage}
                  </div>
                )}
              </div>

              <div className="aim5-im-transcript">
                {conversationMessages.length === 0 ? (
                  <div className="aim5-im-empty">
                    Instant Message session started with {activeBuddy.name} (
                    {activeBuddy.screenName}).
                  </div>
                ) : (
                  conversationMessages.map((msg) => {
                    const isFromActiveAccount = msg.fromId === activeSender.id;
                    const s = msg.style;
                    return (
                      <div key={msg.id} className="aim5-msg-row">
                        <span
                          className={`aim5-msg-author ${
                            isFromActiveAccount ? "self" : "buddy"
                          }`}
                        >
                          {msg.fromName}{" "}
                          <span className="aim5-msg-time">({msg.timestamp})</span>:
                        </span>{" "}
                        <span
                          className="aim5-msg-body"
                          style={{
                            color: s?.textColor || "#000000",
                            backgroundColor:
                              s?.bgColor && s.bgColor !== "transparent"
                                ? s.bgColor
                                : "transparent",
                            fontFamily: s?.fontFamily || "Arial, sans-serif",
                            fontWeight: s?.bold ? "bold" : "normal",
                            fontStyle: s?.italic ? "italic" : "normal",
                            textDecoration: s?.underline ? "underline" : "none",
                            padding:
                              s?.bgColor && s.bgColor !== "transparent" ? "1px 4px" : "0",
                          }}
                        >
                          {msg.text}
                        </span>
                      </div>
                    );
                  })
                )}
                {isBuddyTyping && (
                  <div className="aim5-typing-line">
                    {activeBuddy.name} is typing a message...
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>

              <div className="aim5-format-ribbon">
                <label className="aim5-ribbon-color" title="Text Color">
                  <span
                    className="aim5-ribbon-a-fg"
                    style={{
                      color: msgTextColor,
                      borderBottom: `3px solid ${msgTextColor}`,
                    }}
                  >
                    A
                  </span>
                  <input
                    type="color"
                    value={msgTextColor}
                    onChange={(e) => setMsgTextColor(e.target.value)}
                  />
                </label>

                <label className="aim5-ribbon-color" title="Background Color">
                  <span
                    className="aim5-ribbon-a-bg"
                    style={{
                      backgroundColor: useMsgBg ? msgBgColor : "#000080",
                      color: "#ffffff",
                    }}
                  >
                    A
                  </span>
                  <input
                    type="color"
                    value={msgBgColor}
                    onChange={(e) => {
                      setMsgBgColor(e.target.value);
                      setUseMsgBg(true);
                    }}
                  />
                </label>

                {useMsgBg && (
                  <button
                    type="button"
                    className="aim5-ribbon-btn"
                    onClick={() => setUseMsgBg(false)}
                    title="Clear background color"
                  >
                    ×BG
                  </button>
                )}

                <div className="aim5-ribbon-sep" />

                <button
                  type="button"
                  className={`aim5-ribbon-btn ${boldText ? "active" : ""}`}
                  onClick={() => setBoldText((v) => !v)}
                  title="Bold"
                >
                  <strong>B</strong>
                </button>
                <button
                  type="button"
                  className={`aim5-ribbon-btn ${italicText ? "active" : ""}`}
                  onClick={() => setItalicText((v) => !v)}
                  title="Italic"
                >
                  <em>I</em>
                </button>
                <button
                  type="button"
                  className={`aim5-ribbon-btn ${underlineText ? "active" : ""}`}
                  onClick={() => setUnderlineText((v) => !v)}
                  title="Underline"
                >
                  <u>U</u>
                </button>

                <div className="aim5-ribbon-sep" />

                <XpSelect
                  className="aim5-font-dropdown"
                  value={msgFont}
                  options={RETRO_FONTS}
                  onChange={setMsgFont}
                  title="Font Family"
                  style={{ width: 130 }}
                />
              </div>

              {isMyAccountMuted ? (
                <div className="aim5-mute-banner">
                  AIM Warning Penalty: Your Warning Level is at 100%. You are temporarily
                  blocked from sending messages until your Warning Level decays (-5% every 15s).
                </div>
              ) : (
                <textarea
                  className="aim5-im-input"
                  rows={3}
                  placeholder={
                    cooldownSeconds > 0
                      ? `Rate limited due to your ${myWarnLevel}% Warn Level. Wait ${cooldownSeconds}s...`
                      : `Write an instant message to ${activeBuddy.name}...`
                  }
                  value={draft}
                  disabled={cooldownSeconds > 0}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={handleKeyDown}
                  style={{
                    color: msgTextColor,
                    backgroundColor: useMsgBg ? msgBgColor : "#ffffff",
                    fontFamily: msgFont,
                    fontWeight: boldText ? "bold" : "normal",
                    fontStyle: italicText ? "italic" : "normal",
                    textDecoration: underlineText ? "underline" : "none",
                  }}
                />
              )}

              <div className="aim5-im-bottombar">
                <div className="aim5-im-bottom-left">
                  <button
                    type="button"
                    className="aim5-action-tile"
                    onClick={() => setWarnModalOpen(true)}
                    disabled={!buddyHasSentMessage}
                    title={
                      buddyHasSentMessage
                        ? "Warn this user (Normal +20% or Anonymous +5%)"
                        : "You can only warn a user after they have sent you a message"
                    }
                  >
                    <img src="/xp/icons/897(32x32).png" alt="" />
                    <span>Warn</span>
                  </button>

                  <button
                    type="button"
                    className="aim5-action-tile"
                    onClick={() => toggleBlockContact(activeBuddy.id)}
                    title="Bloquear / Desbloquear este contato"
                  >
                    <img src="/xp/icons/stop.png" alt="" />
                    <span>{activeBuddy.blocked ? "Unblock" : "Block"}</span>
                  </button>

                  <button
                    type="button"
                    className="aim5-action-tile"
                    onClick={() => clearConversation(activeSender.id, activeBuddy.id)}
                    title="Limpar histórico de mensagens"
                  >
                    <img src="/xp/icons/refresh.png" alt="" />
                    <span>Clear</span>
                  </button>
                </div>

                <button
                  type="button"
                  className="aim5-action-tile aim5-send-tile"
                  onClick={handleSend}
                  disabled={
                    !draft.trim() ||
                    Boolean(activeBuddy.blocked) ||
                    isMyAccountMuted ||
                    cooldownSeconds > 0
                  }
                >
                  <img src="/xp/icons/aim-icon.svg" alt="" />
                  <span>{cooldownSeconds > 0 ? `Wait ${cooldownSeconds}s` : "Send"}</span>
                </button>
              </div>
            </>
          ) : (
            <div className="aim5-im-empty">Select a buddy from your Buddy List.</div>
          )}
        </section>
      </div>
    </div>
  );
}
