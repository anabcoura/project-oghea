import { useState } from "react";
import {
  type AolContact,
  type AolStatus,
  useAolStore,
} from "../../stores/useAolStore";
import {
  XP_AVATAR_OPTIONS,
  useSessionStore,
} from "../../stores/useSessionStore";
import { useWindowStore } from "../../stores/useWindowStore";
import { XpSelect } from "../common/XpSelect";
import { AvatarPicker } from "../common/AvatarPicker";

const RETRO_FONTS = [
  { label: "Arial", value: "Arial, sans-serif" },
  { label: "Tahoma", value: "Tahoma, sans-serif" },
  { label: "Comic Sans MS", value: "Comic Sans MS, cursive, sans-serif" },
  { label: "Courier New", value: "Courier New, monospace" },
  { label: "Times New Roman", value: "Times New Roman, serif" },
  { label: "Georgia", value: "Georgia, serif" },
  { label: "Impact", value: "Impact, sans-serif" },
];

export function MasterNpcManager() {
  const currentUser = useSessionStore((state) => state.currentUser);
  const actingAs = useSessionStore((state) => state.actingAs);
  const switchPersona = useSessionStore((state) => state.switchPersona);

  const contacts = useAolStore((state) => state.contacts);
  const toggleContactOnline = useAolStore((state) => state.toggleContactOnline);
  const toggleContactAi = useAolStore((state) => state.toggleContactAi);
  const resetWarnLevel = useAolStore((state) => state.resetWarnLevel);
  const setNpcWizardOpen = useAolStore((state) => state.setNpcWizardOpen);
  const updateNpc = useAolStore((state) => state.updateNpc);

  const openWindow = useWindowStore((state) => state.openWindow);

  const [editingNpcId, setEditingNpcId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [screenName, setScreenName] = useState("");
  const [avatar, setAvatar] = useState(XP_AVATAR_OPTIONS[1].src);
  const [status, setStatus] = useState<AolStatus>("online");
  const [location, setLocation] = useState("");
  const [occupation, setOccupation] = useState("");
  const [awayMessage, setAwayMessage] = useState("");
  const [bio, setBio] = useState("");
  const [textColor, setTextColor] = useState("#0d234a");
  const [bgColor, setBgColor] = useState("#eef3fa");
  const [fontFamily, setFontFamily] = useState("Tahoma, sans-serif");
  const [aiEnabled, setAiEnabled] = useState(true);
  const [aiSystemPrompt, setAiSystemPrompt] = useState("");
  const [aiRepliesText, setAiRepliesText] = useState("");
  const [aiWarnReactionsText, setAiWarnReactionsText] = useState("");

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const npcs = contacts.filter((c) => c.isNpc);
  const players = contacts.filter((c) => !c.isNpc);

  const handleLaunchNpcCreationInAim = () => {
    setNpcWizardOpen(true);
    openWindow("aol");
  };

  const handleAssumeNpcInAim = (npc: AolContact) => {
    switchPersona({
      id: npc.id,
      ownerDiscordId: currentUser?.ownerDiscordId || "master",
      name: npc.name,
      avatar: npc.avatar,
      role: "player",
      isNpc: true,
    });
    setNpcWizardOpen(false);
    openWindow("aol");
  };

  const handleStartEdit = (npc: AolContact) => {
    setEditingNpcId(npc.id);
    setName(npc.name);
    setScreenName(npc.screenName);
    setAvatar(npc.avatar || XP_AVATAR_OPTIONS[1].src);
    setStatus(npc.status);
    setLocation(npc.location || "");
    setOccupation(npc.occupation || "");
    setAwayMessage(npc.awayMessage || "");
    setBio(npc.bio || "");
    setTextColor(npc.profileStyle?.textColor || "#0d234a");
    setBgColor(
      npc.profileStyle?.bgColor && npc.profileStyle.bgColor !== "transparent"
        ? npc.profileStyle.bgColor
        : "#eef3fa"
    );
    setFontFamily(npc.profileStyle?.fontFamily || "Tahoma, sans-serif");
    setAiEnabled(npc.aiEnabled);
    setAiSystemPrompt(npc.aiSystemPrompt || "");
    setAiRepliesText((npc.aiReplies || []).join("\n"));
    setAiWarnReactionsText((npc.aiWarnReactions || []).join("\n"));
    setFeedback(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingNpcId) return;

    const cleanName = name.trim();
    const cleanSn = screenName.trim().replace(/\s+/g, "_");
    if (cleanName.length < 2) {
      setFeedback({
        type: "err",
        text: "O nome do NPC precisa ter pelo menos 2 caracteres.",
      });
      return;
    }
    if (cleanSn.length < 3) {
      setFeedback({
        type: "err",
        text: "O Screen Name precisa ter pelo menos 3 caracteres.",
      });
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      const replies = aiRepliesText
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);
      const warnReactions = aiWarnReactionsText
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);

      await updateNpc(editingNpcId, {
        name: cleanName,
        screenName: cleanSn,
        avatar,
        status,
        location: location.trim(),
        occupation: occupation.trim(),
        awayMessage: awayMessage.trim(),
        bio: bio.trim(),
        profileStyle: {
          textColor,
          bgColor,
          fontFamily,
        },
        aiEnabled,
        aiSystemPrompt: aiSystemPrompt.trim(),
        aiReplies: replies,
        aiWarnReactions: warnReactions,
      });

      setEditingNpcId(null);
      setFeedback({
        type: "ok",
        text: `NPC "${cleanName}" atualizado com sucesso!`,
      });
    } catch (err) {
      setFeedback({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : "Erro ao salvar alteracoes do NPC.",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: "grid", gap: 10 }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 10,
          flexWrap: "wrap",
          paddingBottom: 6,
          borderBottom: "1px solid #d0cfc8",
        }}
      >
        <div>
          <h4 style={{ margin: "0 0 2px 0" }}>
            Gerenciador de NPCs, Agentes de IA e AOL
          </h4>
          <p style={{ margin: 0, fontSize: 11, color: "#444" }}>
            Crie novos NPCs pelo fluxo clássico do AIM ou edite os NPCs atuais em
            tempo real.
          </p>
        </div>

        <button
          type="button"
          onClick={handleLaunchNpcCreationInAim}
          style={{ fontWeight: "bold", padding: "4px 10px" }}
        >
          + Criar Novo NPC no AIM
        </button>
      </div>

      {feedback && (
        <div
          style={{
            padding: "6px 8px",
            fontSize: 11,
            border: `1px solid ${feedback.type === "ok" ? "#2d8a34" : "#b91c1c"}`,
            background: feedback.type === "ok" ? "#eefbee" : "#fff1f1",
            color: feedback.type === "ok" ? "#155724" : "#991b1b",
          }}
        >
          {feedback.text}
        </div>
      )}

      {/* Lista e Editor de NPCs */}
      <div style={{ display: "grid", gap: 10 }}>
        {npcs.map((c) => {
          const isEditing = editingNpcId === c.id;
          const isCurrentPersona = actingAs?.id === c.id;
          return (
            <fieldset
              key={c.id}
              style={{
                padding: 8,
                background: isCurrentPersona ? "#f4f8ff" : undefined,
              }}
            >
              <legend>
                <img
                  src={c.avatar || "/xp/icons/676(32x32).png"}
                  alt=""
                  style={{
                    width: 16,
                    height: 16,
                    verticalAlign: "middle",
                    marginRight: 5,
                  }}
                />
                <strong>{c.name}</strong> ({c.screenName})
                {isCurrentPersona ? " [Controlando Agora]" : ""} — Warn:{" "}
                <strong
                  style={{
                    color: (c.warnLevel || 0) > 0 ? "#cc0000" : "inherit",
                  }}
                >
                  {c.warnLevel || 0}%
                </strong>
              </legend>

              <div
                style={{
                  display: "flex",
                  gap: 12,
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    gap: 14,
                    alignItems: "center",
                    flexWrap: "wrap",
                  }}
                >
                  <div className="field-row">
                    <input
                      id={`online-${c.id}`}
                      type="checkbox"
                      checked={c.status !== "offline"}
                      onChange={() => void toggleContactOnline(c.id)}
                    />
                    <label htmlFor={`online-${c.id}`}>Visível como Online</label>
                  </div>

                  <div className="field-row">
                    <input
                      id={`ai-${c.id}`}
                      type="checkbox"
                      checked={c.aiEnabled}
                      onChange={() => void toggleContactAi(c.id)}
                    />
                    <label htmlFor={`ai-${c.id}`}>
                      Resposta Automática (IA)
                    </label>
                  </div>
                </div>

                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    onClick={() => handleAssumeNpcInAim(c)}
                    disabled={isCurrentPersona}
                  >
                    {isCurrentPersona ? "Ativo no AIM" : "Assumir no AIM"}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      isEditing ? setEditingNpcId(null) : handleStartEdit(c)
                    }
                  >
                    {isEditing ? "Fechar Edição" : "Editar NPC"}
                  </button>

                  {(c.warnLevel || 0) > 0 && (
                    <button
                      type="button"
                      onClick={() => void resetWarnLevel(c.id)}
                    >
                      Zerar Warn (0%)
                    </button>
                  )}
                </div>
              </div>

              {isEditing && (
                <form
                  onSubmit={(e) => void handleSaveEdit(e)}
                  style={{
                    marginTop: 10,
                    paddingTop: 10,
                    borderTop: "1px solid #d0cfc8",
                    display: "grid",
                    gap: 8,
                  }}
                >
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "1fr 1fr",
                      gap: 8,
                    }}
                  >
                    <div>
                      <label
                        htmlFor={`edit-name-${c.id}`}
                        style={{ display: "block", marginBottom: 2 }}
                      >
                        <strong>Nome do NPC:</strong>
                      </label>
                      <input
                        id={`edit-name-${c.id}`}
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        style={{ width: "100%" }}
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={`edit-sn-${c.id}`}
                        style={{ display: "block", marginBottom: 2 }}
                      >
                        <strong>Screen Name (AIM):</strong>
                      </label>
                      <input
                        id={`edit-sn-${c.id}`}
                        type="text"
                        value={screenName}
                        onChange={(e) => setScreenName(e.target.value)}
                        style={{ width: "100%" }}
                      />
                    </div>
                  </div>

                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "1fr 1fr",
                      gap: 8,
                    }}
                  >
                    <div>
                      <label
                        htmlFor={`edit-avatar-${c.id}`}
                        style={{ display: "block", marginBottom: 2 }}
                      >
                        Ícone / Avatar:
                      </label>
                      <AvatarPicker
                        idPrefix={`edit-avatar-${c.id}`}
                        value={avatar}
                        onChange={setAvatar}
                      />
                    </div>

                    <div>
                      <label
                        htmlFor={`edit-status-${c.id}`}
                        style={{ display: "block", marginBottom: 2 }}
                      >
                        Status no AIM:
                      </label>
                      <XpSelect
                        id={`edit-status-${c.id}`}
                        value={status}
                        onChange={(v) => setStatus(v as AolStatus)}
                        style={{ width: "100%" }}
                        options={[
                          { value: "online", label: "Online" },
                          { value: "away", label: "Away (Ausente)" },
                          { value: "offline", label: "Offline" },
                        ]}
                      />
                    </div>
                  </div>

                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "1fr 1fr",
                      gap: 8,
                    }}
                  >
                    <div>
                      <label
                        htmlFor={`edit-loc-${c.id}`}
                        style={{ display: "block", marginBottom: 2 }}
                      >
                        Localização:
                      </label>
                      <input
                        id={`edit-loc-${c.id}`}
                        type="text"
                        value={location}
                        onChange={(e) => setLocation(e.target.value)}
                        style={{ width: "100%" }}
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={`edit-occ-${c.id}`}
                        style={{ display: "block", marginBottom: 2 }}
                      >
                        Ocupação:
                      </label>
                      <input
                        id={`edit-occ-${c.id}`}
                        type="text"
                        value={occupation}
                        onChange={(e) => setOccupation(e.target.value)}
                        style={{ width: "100%" }}
                      />
                    </div>
                  </div>

                  <div
                    style={{
                      display: "flex",
                      gap: 10,
                      alignItems: "center",
                      flexWrap: "wrap",
                    }}
                  >
                    <div>
                      <label htmlFor={`edit-fg-${c.id}`}>Cor da Letra: </label>
                      <input
                        id={`edit-fg-${c.id}`}
                        type="color"
                        value={textColor}
                        onChange={(e) => setTextColor(e.target.value)}
                      />
                    </div>
                    <div>
                      <label htmlFor={`edit-bg-${c.id}`}>Cor do Fundo: </label>
                      <input
                        id={`edit-bg-${c.id}`}
                        type="color"
                        value={bgColor}
                        onChange={(e) => setBgColor(e.target.value)}
                      />
                    </div>
                    <div style={{ flex: 1, minWidth: 140 }}>
                      <label htmlFor={`edit-font-${c.id}`}>Fonte: </label>
                      <XpSelect
                        id={`edit-font-${c.id}`}
                        value={fontFamily}
                        options={RETRO_FONTS}
                        onChange={setFontFamily}
                        style={{ width: 140 }}
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor={`edit-away-${c.id}`}
                      style={{ display: "block", marginBottom: 2 }}
                    >
                      Recado de Ausência (Away Message):
                    </label>
                    <input
                      id={`edit-away-${c.id}`}
                      type="text"
                      value={awayMessage}
                      onChange={(e) => setAwayMessage(e.target.value)}
                      style={{
                        width: "100%",
                        color: textColor,
                        backgroundColor: bgColor,
                        fontFamily,
                      }}
                    />
                  </div>

                  <div>
                    <label
                      htmlFor={`edit-bio-${c.id}`}
                      style={{ display: "block", marginBottom: 2 }}
                    >
                      Bio Pública (Get Buddy Info no AIM):
                    </label>
                    <textarea
                      id={`edit-bio-${c.id}`}
                      rows={2}
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      style={{
                        width: "100%",
                        color: textColor,
                        backgroundColor: bgColor,
                        fontFamily,
                      }}
                    />
                  </div>

                  <div>
                    <label
                      htmlFor={`edit-prompt-${c.id}`}
                      style={{ display: "block", marginBottom: 2 }}
                    >
                      <strong>Personalidade e Segredos do Agente de IA (System Prompt):</strong>
                    </label>
                    <textarea
                      id={`edit-prompt-${c.id}`}
                      rows={3}
                      value={aiSystemPrompt}
                      onChange={(e) => setAiSystemPrompt(e.target.value)}
                      placeholder="Instruções de interpretação, contexto da investigação e segredos deste NPC..."
                      style={{ width: "100%" }}
                    />
                  </div>

                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "1fr 1fr",
                      gap: 8,
                    }}
                  >
                    <div>
                      <label
                        htmlFor={`edit-replies-${c.id}`}
                        style={{ display: "block", marginBottom: 2 }}
                      >
                        Frases de Fallback (1 por linha):
                      </label>
                      <textarea
                        id={`edit-replies-${c.id}`}
                        rows={3}
                        value={aiRepliesText}
                        onChange={(e) => setAiRepliesText(e.target.value)}
                        style={{ width: "100%" }}
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={`edit-warns-${c.id}`}
                        style={{ display: "block", marginBottom: 2 }}
                      >
                        Reações ao receber Warn (1 por linha):
                      </label>
                      <textarea
                        id={`edit-warns-${c.id}`}
                        rows={3}
                        value={aiWarnReactionsText}
                        onChange={(e) => setAiWarnReactionsText(e.target.value)}
                        style={{ width: "100%" }}
                      />
                    </div>
                  </div>

                  <div
                    style={{
                      display: "flex",
                      justifyContent: "flex-end",
                      gap: 6,
                      marginTop: 4,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setEditingNpcId(null)}
                      disabled={saving}
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      style={{ fontWeight: "bold" }}
                    >
                      {saving ? "Salvando..." : "Salvar Alterações"}
                    </button>
                  </div>
                </form>
              )}
            </fieldset>
          );
        })}
      </div>

      {/* Seção de Jogadores no AIM */}
      {players.length > 0 && (
        <fieldset style={{ padding: 8, marginTop: 4 }}>
          <legend>
            <strong>Jogadores Registrados no AIM ({players.length})</strong>
          </legend>
          <div style={{ display: "grid", gap: 6 }}>
            {players.map((p) => (
              <div
                key={p.id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "4px 6px",
                  background: "#f7f6f2",
                  border: "1px solid #dedcd3",
                }}
              >
                <span>
                  <strong>{p.name}</strong> ({p.screenName}) — Status:{" "}
                  {p.status} | Warn:{" "}
                  <strong
                    style={{
                      color: (p.warnLevel || 0) > 0 ? "#cc0000" : "inherit",
                    }}
                  >
                    {p.warnLevel || 0}%
                  </strong>
                </span>
                {(p.warnLevel || 0) > 0 && (
                  <button
                    type="button"
                    onClick={() => void resetWarnLevel(p.id)}
                  >
                    Zerar Warn (0%)
                  </button>
                )}
              </div>
            ))}
          </div>
        </fieldset>
      )}
    </div>
  );
}
