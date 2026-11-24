import { useEffect, useRef, useState } from "react";
import { MASTER_NPCS, useSessionStore } from "../../stores/useSessionStore";
import { type AolTextStyle, useAolStore } from "../../stores/useAolStore";
import { useWindowStore } from "../../stores/useWindowStore";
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

export function AolMessenger() {
  const currentUser = useSessionStore((state) => state.currentUser);
  const actingAs = useSessionStore((state) => state.actingAs);
  const switchPersona = useSessionStore((state) => state.switchPersona);

  const contacts = useAolStore((state) => state.contacts);
  const selectedBuddyId = useAolStore((state) => state.selectedBuddyId);
  const messages = useAolStore((state) => state.messages);
  const typingByContactId = useAolStore((state) => state.typingByContactId);
  const unreadByContactId = useAolStore((state) => state.unreadByContactId);
  const selectBuddy = useAolStore((state) => state.selectBuddy);
  const sendMessage = useAolStore((state) => state.sendMessage);
  const updateContactProfile = useAolStore((state) => state.updateContactProfile);
  const warnContact = useAolStore((state) => state.warnContact);
  const decayAllWarnLevels = useAolStore((state) => state.decayAllWarnLevels);
  const toggleBlockContact = useAolStore((state) => state.toggleBlockContact);
  const clearConversation = useAolStore((state) => state.clearConversation);

  const openWindow = useWindowStore((state) => state.openWindow);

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

  // Modal de Warn do AIM (Normal +20% vs Anonimo +5%) e Cooldown de Rate Limit
  const [warnModalOpen, setWarnModalOpen] = useState(false);
  const [warnAnonymous, setWarnAnonymous] = useState(false);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  const [rightPanelMode, setRightPanelMode] = useState<
    "chat" | "buddy-profile" | "edit-my-profile"
  >("chat");

  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const isMaster = currentUser?.role === "master";
  const activeSender = isMaster
    ? actingAs?.isNpc
      ? actingAs
      : MASTER_NPCS[0]
    : currentUser;

  const myAolProfile = contacts.find((c) => c.id === activeSender?.id);
  const myWarnLevel = myAolProfile?.warnLevel || 0;
  const isMyAccountMuted = myWarnLevel >= 100;

  // Estados do editor de perfil / Away Message do AIM
  const [editAway, setEditAway] = useState("");
  const [editLocation, setEditLocation] = useState("");
  const [editOccupation, setEditOccupation] = useState("");
  const [editBio, setEditBio] = useState("");
  const [editProfileTextColor, setEditProfileTextColor] = useState("#00ff41");
  const [editProfileBgColor, setEditProfileBgColor] = useState("#0a0a0a");
  const [editProfileFont, setEditProfileFont] = useState("Comic Sans MS, cursive, sans-serif");

  const visibleContacts = contacts.filter((c) => c.id !== activeSender?.id);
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

  // Regra real do AIM: só é possível dar Warn se o contato já enviou pelo menos 1 mensagem na conversa
  const buddyHasSentMessage = conversationMessages.some(
    (m) => m.fromId === activeBuddy?.id
  );

  useEffect(() => {
    if (rightPanelMode === "chat") {
      chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [conversationMessages.length, activeBuddy?.id, activeSender?.id, rightPanelMode]);

  // Timer de contagem regressiva do Rate Limit (quando seu Warn Level >= 30%)
  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = setInterval(() => {
      setCooldownSeconds((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldownSeconds]);

  // Decaimento automático do Warn Level (-5% a cada 15 segundos online sem levar novo Warn)
  useEffect(() => {
    const decayTimer = setInterval(() => {
      decayAllWarnLevels();
    }, 15000);
    return () => clearInterval(decayTimer);
  }, [decayAllWarnLevels]);

  if (!currentUser || !activeSender) return null;

  const handleOpenEditMyProfile = () => {
    if (myAolProfile) {
      setEditAway(myAolProfile.awayMessage || "");
      setEditLocation(myAolProfile.location || "");
      setEditOccupation(myAolProfile.occupation || "");
      setEditBio(myAolProfile.bio || "");
      setEditProfileTextColor(myAolProfile.profileStyle?.textColor || "#000000");
      setEditProfileBgColor(myAolProfile.profileStyle?.bgColor || "#ffffff");
      setEditProfileFont(myAolProfile.profileStyle?.fontFamily || "Arial, sans-serif");
    }
    setRightPanelMode("edit-my-profile");
  };

  const handleSaveMyProfile = () => {
    if (!myAolProfile) return;
    updateContactProfile(myAolProfile.id, {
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

    // Se a sua própria conta estiver com Warn Level >= 30%, aplica o Rate Limit real do AIM!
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
      {/* Barra de Menu Superior Clássica do AIM 5.5 + Seu Próprio Warn Level */}
      <nav className="aim5-menubar">
        <span className="aim5-menu-item"><u>M</u>y AIM</span>
        <span className="aim5-menu-item"><u>P</u>eople</span>
        <span className="aim5-menu-item"><u>I</u>nsert</span>
        <span className="aim5-menu-item"><u>H</u>elp</span>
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

      {/* Modal Clássico do AIM quando você clica em "Warn" */}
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
        {/* ============================================================
            JANELA ESQUERDA: AIM Buddy List
            ============================================================ */}
        <aside className="aim5-buddylist-pane">
          <div className="aim5-logo-banner">
            <img src="/xp/icons/aim-icon.svg" alt="AIM" className="aim5-running-man" />
            <div className="aim5-banner-text">
              <div className="aim5-banner-brand">AIM</div>
              <div className="aim5-banner-sub">AOL Instant Messenger</div>
            </div>
          </div>

          {isMaster && (
            <div className="aim5-master-bar">
              <label htmlFor="aim-npc-select">NPC Ativo:</label>
              <select
                id="aim-npc-select"
                value={activeSender.id}
                onChange={(e) => {
                  const npc = MASTER_NPCS.find((n) => n.id === e.target.value);
                  if (npc) {
                    switchPersona(npc);
                    const playerContact = contacts.find((c) => !c.isNpc);
                    if (playerContact) selectBuddy(playerContact.id);
                    setRightPanelMode("chat");
                  }
                }}
              >
                {MASTER_NPCS.map((npc) => (
                  <option key={npc.id} value={npc.id}>
                    {npc.name}
                  </option>
                ))}
              </select>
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
              onClick={() => setBuddyTab("setup")}
            >
              List Setup
            </button>
          </div>

          <div className="aim5-buddy-listbox">
            <div className="aim5-group-header">
              <span>▼ Buddies ({onlineContacts.length}/{visibleContacts.length})</span>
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

        {/* ============================================================
            JANELA DIREITA: Instant Message (IM) / Get Buddy Info
            ============================================================ */}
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
                  <select
                    id="prof-font"
                    value={editProfileFont}
                    onChange={(e) => setEditProfileFont(e.target.value)}
                  >
                    {RETRO_FONTS.map((f) => (
                      <option key={f.value} value={f.value}>
                        {f.label}
                      </option>
                    ))}
                  </select>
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
                <button type="button" onClick={() => openWindow("social")}>
                  ZakariaNet Profile (IE6)
                </button>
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

                <select
                  className="aim5-font-dropdown"
                  value={msgFont}
                  onChange={(e) => setMsgFont(e.target.value)}
                  title="Font Family"
                >
                  {RETRO_FONTS.map((f) => (
                    <option key={f.value} value={f.value}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Aviso de Punição se o seu próprio Warn Level estiver em 100% ou em Rate Limit */}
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
