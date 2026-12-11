import { useEffect, useRef } from "react";
import { useAolStore } from "../../stores/useAolStore";
import { useSessionStore } from "../../stores/useSessionStore";
import { useWindowStore } from "../../stores/useWindowStore";
import { playAimSound, preloadAimSounds } from "../../utils/aimSounds";

/**
 * Observes AIM state while the messenger is open and signed in, playing the
 * classic cues for new messages, sent messages, buddies and warnings.
 */
export function AimSoundEffects() {
  const currentUser = useSessionStore((state) => state.currentUser);
  const actingAs = useSessionStore((state) => state.actingAs);
  const signedInContactByXpUser = useAolStore(
    (state) => state.signedInContactByXpUser
  );
  const contacts = useAolStore((state) => state.contacts);
  const messages = useAolStore((state) => state.messages);
  const aimOpen = useWindowStore((state) => state.windows.aol.isOpen);

  const identityId =
    currentUser?.role === "master"
      ? actingAs?.id || null
      : currentUser
        ? signedInContactByXpUser[currentUser.id] || null
        : null;
  const activeContact = identityId
    ? contacts.find((contact) => contact.id === identityId)
    : undefined;
  const listening = Boolean(aimOpen && activeContact);

  // Carrega o pack em segundo plano para o primeiro cue ja sair em WAV.
  useEffect(() => {
    if (aimOpen) void preloadAimSounds();
  }, [aimOpen]);

  const workingStatuses = useRef<Map<string, boolean> | null>(null);
  const knownMessageIds = useRef<Set<string>>(new Set());
  const armedRef = useRef(false);
  const identityRef = useRef<string | null>(null);

  useEffect(() => {
    if (!listening || !identityId) {
      armedRef.current = false;
      identityRef.current = null;
      knownMessageIds.current.clear();
      workingStatuses.current = null;
      return;
    }

    const identityChanged = identityRef.current !== identityId;
    if (!armedRef.current || identityChanged) {
      // Primeira leitura (ou troca de personagem): apenas registra a base.
      knownMessageIds.current = new Set(messages.map((message) => message.id));
      const statuses = new Map<string, boolean>();
      contacts.forEach((contact) => {
        statuses.set(contact.id, contact.status !== "offline");
      });
      workingStatuses.current = statuses;
      identityRef.current = identityId;
      armedRef.current = true;
      return;
    }

    const addedMessages = messages.filter(
      (message) => !knownMessageIds.current.has(message.id)
    );
    if (addedMessages.length > 0) {
      addedMessages.forEach((message) =>
        knownMessageIds.current.add(message.id)
      );

      const incoming = addedMessages.find(
        (message) =>
          message.toId === identityId &&
          message.fromId !== identityId &&
          message.fromName !== "AIM System"
      );
      const warning = addedMessages.find(
        (message) =>
          message.fromName === "AIM System" &&
          (message.toId === identityId || message.fromId === identityId)
      );
      const sent = addedMessages.find(
        (message) =>
          message.fromId === identityId && message.toId !== identityId
      );

      if (warning) {
        playAimSound("warning");
      } else if (incoming) {
        playAimSound("message");
      } else if (sent) {
        playAimSound("send");
      }
    }

    const buddies = new Set(activeContact?.buddyIds || []);
    const previousStatuses = workingStatuses.current;
    let signedOn = false;
    let signedOff = false;

    contacts.forEach((contact) => {
      const isOnline = contact.status !== "offline";
      if (previousStatuses) {
        const wasOnline = previousStatuses.get(contact.id);
        if (
          wasOnline !== undefined &&
          wasOnline !== isOnline &&
          buddies.has(contact.id) &&
          contact.id !== identityId
        ) {
          if (isOnline) signedOn = true;
          else signedOff = true;
        }
      }
    });

    // A base acompanha todos os contatos, mesmo os que não são buddies.
    const statuses = new Map<string, boolean>();
    contacts.forEach((contact) => {
      statuses.set(contact.id, contact.status !== "offline");
    });
    workingStatuses.current = statuses;
    identityRef.current = identityId;

    if (signedOn) playAimSound("signOn");
    if (signedOff) playAimSound("signOff");
  }, [activeContact, contacts, identityId, listening, messages]);

  return null;
}
