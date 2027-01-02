import { tz } from "@date-fns/tz";
import { format, subDays } from "date-fns";

import {
  formatDate,
  formatDayHeading,
  formatDayHeadingWithYear,
  formatTime,
  formatWeekday,
} from "#/lib/dates.ts";
import { formatPhone } from "#/lib/argentine-phone.ts";
import { practiceTimeZone } from "#/lib/dates.ts";
import type { MediaKind, MessageMedia } from "#/lib/message-media.ts";
import { reactionType } from "#/lib/reactions.ts";
import type { OpenHandoff } from "#/organization/handoff-inbox.ts";
import type {
  ConversationHold,
  ConversationSummary,
  ConversationWindow,
  InboxMessage,
} from "#/organization/inbox.ts";

// How the inbox writes a message, in the list and in the conversation.

/** What a photo, a video or a file is called, in place of words. */
const mediaLabels = new Map(
  Object.entries({
    image: "Foto",
    video: "Video",
    document: "Archivo",
  }),
);

const inOffices = { in: tz(practiceTimeZone) };

// Organizations have no zone of their own yet, and a message belongs to no
// office; every office starts in this one.
/** The time a bubble shows, `17:31`: its day is the separator above it. */
export function messageClock(sentAt: number) {
  return formatTime(sentAt, practiceTimeZone);
}

/** The day of `at`, in the practice's zone, as `2026-11-10`. */
function dayOf(at: number) {
  return format(at, "yyyy-MM-dd", inOffices);
}

/**
 * The chat's separator for the day of `at`: `Hoy`, `Ayer`, the weekday within
 * the last week (`Jueves`), or `Martes 10 de noviembre`, with its year when not
 * this one's.
 */
export function dayLabel(at: number, now: number) {
  const day = dayOf(at);
  if (day === dayOf(now)) {
    return "Hoy";
  }
  if (day === dayOf(subDays(now, 1, inOffices).getTime())) {
    return "Ayer";
  }
  // Seven days back is today's weekday again, so it takes its date.
  if ([2, 3, 4, 5, 6].some((back) => day === dayOf(subDays(now, back, inOffices).getTime()))) {
    return formatWeekday(at, practiceTimeZone);
  }
  const sameYear = day.slice(0, 4) === dayOf(now).slice(0, 4);
  return sameYear
    ? formatDayHeading(at, practiceTimeZone)
    : formatDayHeadingWithYear(at, practiceTimeZone);
}

/** `items`, in their order, split where the day of `at` changes, each run under its separator. */
export function byDay<Item>(items: Item[], at: (item: Item) => number, now: number) {
  const days: { label: string; items: Item[] }[] = [];
  let current: string | null = null;
  let run: Item[] = [];
  for (const item of items) {
    const day = dayOf(at(item));
    if (day !== current) {
      run = [];
      days.push({ label: dayLabel(at(item), now), items: run });
      current = day;
    }
    run.push(item);
  }
  return days;
}

/** When a list's row says its last message was: the hour today, else the day, short. */
export function rowTime(at: number, now: number) {
  const day = dayOf(at);
  const daysAgo = [0, 1, 2, 3, 4, 5, 6].findIndex(
    (back) => day === dayOf(subDays(now, back, inOffices).getTime()),
  );
  if (daysAgo === 0) {
    return messageClock(at);
  }
  return daysAgo === -1 ? formatDate(at, practiceTimeZone) : dayLabel(at, now);
}

export const deletedText = "Mensaje eliminado";

/**
 * What a message says in words of its own: all it says without media, and beside media, a voice
 * note's transcript or a caption, with its kind or name first once Meta deleted what it brought.
 */
export function ownWords(message: InboxMessage, now: number): string | null {
  const { media, text } = message;
  if (media === null || message.type === "audio") {
    return messageText(message);
  }
  const caption = text === null || text === "" ? null : text;
  if (mediaAction(media, now) !== null) {
    return caption;
  }
  const named = messageText(message);
  return caption === null || named === caption ? named : `${named}\n${caption}`;
}

/** The message's words, or what stands in their place: a voice note's are its transcript. */
export function messageText(message: InboxMessage) {
  if (message.deleted) {
    return deletedText;
  }
  if (message.type === "audio") {
    if (message.text === null) {
      return "Nota de voz sin transcribir";
    }
    return message.text === ""
      ? "Nota de voz que no se pudo entender"
      : `Nota de voz: ${message.text}`;
  }
  // One whose message the inbox holds shows under it instead (`-chat.tsx`).
  if (message.type === reactionType) {
    return message.text
      ? `Reaccionó con ${message.text} a un mensaje anterior`
      : "Quitó una reacción a un mensaje anterior";
  }
  if (message.media?.filename) {
    return `${mediaLabels.get(message.type) ?? "Archivo"}: ${message.media.filename}`;
  }
  return message.text ?? mediaLabels.get(message.type) ?? `Mensaje sin texto (${message.type})`;
}

/** The button that opens each kind of media from Meta. */
const mediaActions: Record<MediaKind, string> = {
  audio: "Escuchar",
  image: "Ver foto",
  video: "Ver video",
  document: "Abrir archivo",
};

/** The button that opens `media` at `now`, or `null` once Meta deleted it. */
export function mediaAction(media: MessageMedia, now: number) {
  return now < media.availableUntil ? mediaActions[media.kind] : null;
}

/** Who sent a clinic message, as its footer names it: a member, the practice's phone, or the assistant. */
export interface ClinicSender {
  kind: "member" | "phone" | "assistant";
  name: string;
}

/**
 * Who wrote an outgoing message: the member who replied, staff in the
 * practice's WhatsApp Business app, on its phone or a linked device, which
 * Meta does not tell apart, so `Desde WhatsApp`; or the assistant, which sends
 * the templates too. None for the patient's: their side of the chat says it.
 */
export function clinicSender(message: InboxMessage): ClinicSender | null {
  if (message.direction === "incoming") {
    return null;
  }
  if (message.fromPhone) {
    return { kind: "phone", name: "Desde WhatsApp" };
  }
  if (message.type === "template" || message.sentBy === null) {
    return { kind: "assistant", name: "Asistente" };
  }
  return { kind: "member", name: message.sentBy };
}

/** Who answers the conversation: a member, the practice's WhatsApp app (its phone or a linked device), or the assistant. */
export function holdLabel(hold: ConversationHold | null) {
  if (!hold) {
    return "Asistente";
  }
  return hold.fromPhone ? "Respondida desde WhatsApp" : `Tomada por ${hold.holder}`;
}

/**
 * Whom a reply takes the conversation from, as the question before it names
 * them: another member, or the practice's phone; `null` while the assistant or
 * the reader holds it, when the reply asks nothing.
 */
export function takenFrom(hold: ConversationHold | null) {
  if (!hold || hold.mine) {
    return null;
  }
  return hold.fromPhone || hold.holder === null ? "el teléfono del consultorio" : hold.holder;
}

/** A held reply the box offers, by its handoff. */
export type Suggestion = { handoffId: string; text: string };

/** The held reply the reader may send, which the reply's box suggests, with its handoff; `null` when none. */
export function suggestedReply(
  handoffs: Pick<OpenHandoff, "id" | "heldReply" | "mayUseHeldReply">[],
): Suggestion | null {
  for (const handoff of handoffs) {
    if (handoff.heldReply !== null && handoff.mayUseHeldReply) {
      return { handoffId: handoff.id, text: handoff.heldReply };
    }
  }
  return null;
}

/** The suggestion still offered: none of the held replies that went, or may have; a reply its handoff holds in their place is. */
export function stillSuggested(offered: Suggestion | null, sent: readonly Suggestion[]) {
  const went = sent.some(
    (one) => one.handoffId === offered?.handoffId && one.text === offered.text,
  );
  return went ? null : offered;
}

/** Whether `text` sent is the suggestion, as the server sends it: trimmed. */
export function sendsSuggestion(text: string, suggestion: string) {
  return text.trim() === suggestion.trim();
}

/** Whether the conversation's window is still open at `now`: the page's copy of it does not close by itself. */
export function windowOpenAt(window: ConversationWindow, now: number) {
  return window.open && window.closesAt !== null && window.closesAt > now;
}

/** How long the conversation's window stays open from `now`: `Quedan 20h 14m`. */
export function windowLeft(closesAt: number, now: number) {
  const minutes = Math.max(0, Math.floor((closesAt - now) / 60_000));
  return `Quedan ${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

/** The patients the conversation's number stands for, or none when it stands for no patient. */
export function registeredName(conversation: Pick<ConversationSummary, "patients">) {
  return conversation.patients.length > 0
    ? conversation.patients.map((patient) => patient.name).join(", ")
    : null;
}

/** Whether the conversation's header names patient `patientId` alone, so what concerns them need not. */
export function namedByHeader(
  conversation: Pick<ConversationSummary, "patients">,
  patientId: string,
) {
  return conversation.patients.length === 1 && conversation.patients[0]?.id === patientId;
}

/** The number a conversation is with, or what names a user Meta gave no number of. */
export function numberName(conversation: Pick<ConversationSummary, "phone" | "username">) {
  if (conversation.phone !== null) {
    return formatPhone(conversation.phone);
  }
  return conversation.username ? `${conversation.username} (sin número)` : "Sin número";
}

/** Who the conversation is with: its patients, or its number when it stands for none. */
export function conversationName(
  conversation: Pick<ConversationSummary, "phone" | "username" | "patients">,
) {
  return registeredName(conversation) ?? numberName(conversation);
}
