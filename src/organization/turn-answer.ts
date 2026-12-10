import { eq } from "drizzle-orm";
import { errorClass, log } from "#/lib/log.ts";

import {
  alreadyHandedOffReply,
  emergencyReply,
  optOutReply,
  practitionerHandoffReply,
  unintelligibleVoiceReply,
} from "#/lib/assistant-replies.ts";
import { isWindowOpen } from "#/lib/conversation-window.ts";
import type { HeldReplyCheck } from "#/lib/handoffs.ts";
import { checkReply } from "#/lib/reply-checks.ts";
import { announcesHandoff, leaksInternals } from "#/lib/reply-leaks.ts";

import type { AssistantModel, ModelUsage, ReplyToCheck } from "#/organization/assistant-model.ts";
import { recordModelUsage } from "#/organization/assistant-usage.ts";
import type { CommunicationRules } from "#/organization/communication-rules.ts";
import type { Database } from "#/organization/database.ts";
import { addsToOpen, openHandoff, openHandoffsOf } from "#/organization/handoffs.ts";
import type { TurnToSort } from "#/organization/turn-handoffs.ts";
import { isHeld } from "#/organization/whatsapp-messages.ts";
import { lastIncomingAt } from "#/organization/last-incoming.ts";
import { handoff } from "#/organization/whatsapp-schema.ts";

// What a settled turn of the patient assistant tells the patient
// (docs/domain/assistant.md § Rules it always keeps), for WhatsApp
// (`turn-replies.ts`) and the sandbox (`assistant-sandbox.ts`) alike: a fixed
// reply for a handoff to the practitioner, an opt-out, an emergency, a voice
// note nobody understood or a repeat about an open handoff's topic, and
// nothing for a handoff to reception; otherwise the model's own, which goes
// out only once the fixed checks pass, the clinical check finds nothing
// clinical in it and nothing about a patient the number may not hear about,
// and the code checks (`reply-leaks.ts`) find nothing internal in it nor, in a
// turn that handed off to reception, a word of the handoff. A reply the
// clinical check flags is held on a handoff to the practitioner, who sends or
// fixes it; one the code checks flag, on a handoff to reception. A reply whose
// window closed before it could go is dropped and the conversation handed off
// (docs/domain/messages.md § When Meta limits the number). How a reply goes,
// and whether it may, is the outlet's. Nothing here logs a patient's words.

/** What a settled turn tells the patient: nothing, a fixed reply, or the model's. */
export type Settled =
  /** A member holds the conversation. */
  | "silent"
  | "emergency"
  /** Handed to reception, which tells the patient nothing. */
  | "handedOff"
  /** Handed to the practitioner, whose name the patient is told when it went to the appointment's. */
  | "toPractitioner"
  | "optOutAsked"
  /** Voice notes nobody could understand: the patient is asked to write. */
  | "unintelligible"
  /** Asked again about what an open handoff has: after the model's reply, the patient is told a person has it. */
  | "alreadyHandedOff"
  | "answered";

/** A settled turn: what it tells the patient, and the practitioner a handoff went to, by the name patients read. */
export interface SettledTurn {
  settled: Settled;
  practitioner: string | null;
  /**
   * A handoff to the practitioner in a turn that also made a change: the
   * model's reply about the change goes first, then the fixed one. A repeat
   * about an open handoff sends the model's reply first whether or not it did.
   */
  changed: boolean;
  /** The turn opened a handoff to reception, which the patient is told nothing about. */
  toReception: boolean;
}

/** What a settled turn says something with: none for a member's hold or a handoff to reception. */
export type Saying = Exclude<Settled, "silent" | "handedOff">;

/** Whether the settled turn says anything to the patient. */
export function says(settled: Settled): settled is Saying {
  return settled !== "silent" && settled !== "handedOff";
}

/**
 * A reply by what may keep it from going: the model's words, which a newer
 * message or a change made meanwhile holds; a fixed reply, or the handoff
 * reply in place of a held one, which only the number and its window hold;
 * an emergency's, which goes though a member holds the conversation.
 */
export type ReplyKind = "model" | "fixed" | "emergency" | "handoffReply";

/** Where a settled turn's answer goes: WhatsApp for patients, the sandbox conversation for an admin. */
export interface ReplyOutlet {
  /** Model usage of the checks is recorded as sandbox use when true. */
  sandbox: boolean;
  /** Runs a hold or a handoff: at once for patients, in the run's rolled-back step in the sandbox. */
  write<T>(work: () => T): T;
  /** Whether a person answered the patient's messages the turn answers, from the inbox or the practice's phone. */
  personAnswered(): boolean;
  /** Whether a reply of this kind may go now; read again before each part. */
  mayGo(kind: ReplyKind): boolean;
  /**
   * Says one reply, split as `splitReply` splits it, until a part does not
   * go: the parts that went, and whether every part did.
   */
  say(text: string, how: { kind: ReplyKind; whole: boolean }): Promise<Said>;
}

/** The parts of a reply that went, and whether every part did. */
export interface Said {
  said: string[];
  all: boolean;
}

/** What a turn told the patient, part by part, and the reply a check held, with the check. */
export interface TurnAnswer {
  said: string[];
  held: { text: string; because: HeldReplyCheck } | null;
}

/** A settled turn that says something, with the model's reply and what its checks read. */
export interface TurnToAnswer {
  conversationId: string;
  /** The first names of the patients the number may hear about. */
  patients: string[];
  answered: TurnToSort["answered"];
  settled: Saying;
  practitioner: string | null;
  /** The turn also made a change, which the model's reply states before a handoff's fixed reply. */
  changed: boolean;
  /** The turn opened a handoff to reception, which the model's reply may not announce. */
  toReception: boolean;
  reply: string;
  rules: CommunicationRules;
  /** The turn proposed a change, which its reply states: it goes out whole. */
  proposed: boolean;
}

/**
 * Hands the conversation off when the reply of its turn cannot go because its
 * window closed, and no member holds it nor a handoff is open already: the
 * handoff, opened after the close, tells the patient nothing.
 */
function handOffClosed(database: Database, turn: TurnToAnswer) {
  const { conversationId } = turn;
  if (isWindowOpen(lastIncomingAt(database, conversationId), Date.now())) {
    return;
  }
  database.transaction((tx) => {
    if (isHeld(tx, conversationId) || openHandoffsOf(tx, conversationId).length > 0) {
      return;
    }
    openHandoff(tx, conversationId, {
      reason: "windowClosed",
      forPractitioner: false,
      appointmentId: turn.answered?.appointmentId ?? null,
    });
  });
}

/** The fixed reply a settled turn gets, or `null` for the model's own. */
function fixedReply(turn: TurnToAnswer) {
  const { rules } = turn;
  if (turn.settled === "emergency") {
    return emergencyReply(rules.formOfAddress, rules.phone);
  }
  return {
    toPractitioner: practitionerHandoffReply(rules.formOfAddress, turn.practitioner),
    optOutAsked: optOutReply(rules.formOfAddress),
    unintelligible: unintelligibleVoiceReply(rules.formOfAddress),
    alreadyHandedOff: alreadyHandedOffReply(rules.formOfAddress),
    answered: null,
  }[turn.settled];
}

/**
 * Whether the clinical check holds the reply: clinical, about a patient the
 * number may not hear about, or unchecked because the check failed.
 */
async function clinicalCheckHolds(
  database: Database,
  model: AssistantModel,
  request: Omit<ReplyToCheck, "recordUsage">,
  sandbox: boolean,
) {
  const recordUsage = (used: ModelUsage) =>
    recordModelUsage(database, { ...used, purpose: "clinicalCheck", sandbox });
  const found = await model.checkReply({ ...request, recordUsage }).catch((error: unknown) => {
    // Any failure leaves the reply unchecked, so it is held.
    log.error("clinical-check", "check failed", {
      conversationId: request.conversationId,
      error: errorClass(error),
    });
    return null;
  });
  return !found || found.clinical || found.otherPatient;
}

/**
 * The check that holds the model's `reply`, or `null` when it may go: the
 * clinical one, whose hold goes to the practitioner; else, for reception, the
 * one that finds something internal named or, when `toReception` says the
 * turn handed off to reception, which the patient is told nothing about, the
 * one that finds it says it passed the conversation on. The clinical check
 * runs first, so a reply both flag goes where clinical words may.
 */
async function checkThatHolds(
  database: Database,
  model: AssistantModel,
  outlet: ReplyOutlet,
  turn: TurnToAnswer,
  { reply, toReception }: { reply: string; toReception: boolean },
): Promise<HeldReplyCheck | null> {
  const request = { conversationId: turn.conversationId, reply, patients: turn.patients };
  if (await clinicalCheckHolds(database, model, request, outlet.sandbox)) {
    return "clinical";
  }
  if (leaksInternals(reply)) {
    return "internals";
  }
  return toReception && announcesHandoff(reply) ? "announcedHandoff" : null;
}

/**
 * Holds the reply a code check flagged for reception, which tells the
 * patient nothing: on the conversation's open handoff to reception, such as
 * the one the turn opened, else on a new one; not once someone took the
 * conversation over during the checks. Says whether it held it.
 */
function holdForReception(
  database: Database,
  turn: TurnToAnswer,
  held: NonNullable<TurnAnswer["held"]>,
) {
  const kept = { heldReply: held.text, heldBecause: held.because };
  return database.transaction((tx) => {
    // Taken over during the checks, by a member or the practice's phone: the reply is dropped.
    if (isHeld(tx, turn.conversationId)) {
      return false;
    }
    const open = openHandoffsOf(tx, turn.conversationId).find((one) => !one.forPractitioner);
    if (open) {
      tx.update(handoff).set(kept).where(eq(handoff.id, open.id)).run();
      return true;
    }
    openHandoff(tx, turn.conversationId, {
      reason: "leakedReply",
      forPractitioner: false,
      appointmentId: turn.answered?.appointmentId ?? null,
      ...kept,
    });
    return true;
  });
}

/** Holds a flagged reply for reception through `outlet`, unless a person answered meanwhile; says whether it did. */
function keptForReception(
  database: Database,
  outlet: ReplyOutlet,
  turn: TurnToAnswer,
  held: NonNullable<TurnAnswer["held"]>,
) {
  return !outlet.personAnswered() && outlet.write(() => holdForReception(database, turn, held));
}

/**
 * Opens the handoff to the practitioner that holds `words`, unless one is
 * open already; says the handoff opened, with the practitioner it went to by
 * the name patients read, or `null` when none did.
 */
function openHeldReply(database: Database, turn: TurnToAnswer, words: string) {
  return database.transaction((tx) => {
    const open = openHandoffsOf(tx, turn.conversationId);
    const wanted = {
      reason: "heldReply" as const,
      forPractitioner: true,
      appointmentId: turn.answered?.appointmentId ?? null,
      heldReply: words,
      heldBecause: "clinical" as const,
    };
    return addsToOpen(open, wanted) ? openHandoff(tx, turn.conversationId, wanted) : null;
  });
}

/** The fixed reply to a handoff to the practitioner, as the patient reads it; `null` when the fixed checks fail. */
function handoffReplyText(rules: CommunicationRules, practitioner: string | null) {
  const checked = checkReply(practitionerHandoffReply(rules.formOfAddress, practitioner));
  return checked.ok ? checked.text : null;
}

/**
 * Whether the model's reply goes before the turn's fixed one: about the
 * change a turn handed to the practitioner also made, and on a repeat about
 * an open handoff, about any new request the turn answered.
 */
function repliesFirst(turn: TurnToAnswer) {
  return turn.settled === "alreadyHandedOff" || (turn.settled === "toPractitioner" && turn.changed);
}

/** Nothing said and nothing held. */
const nothing: TurnAnswer = { said: [], held: null };

/** Hands the conversation off, through `outlet`, if its window closed. */
function handOffClosedThrough(database: Database, outlet: ReplyOutlet, turn: TurnToAnswer) {
  outlet.write(() => handOffClosed(database, turn));
}

/**
 * The model's words that go before the fixed reply of a mixed burst: the easy
 * part, answered before the part a person has, once the fixed checks, the
 * clinical check and the code checks pass it. A person has the conversation
 * already, so a clinical hold drops the words, and a code check's hold goes to
 * reception.
 */
async function modelFirst(
  database: Database,
  model: AssistantModel,
  outlet: ReplyOutlet,
  turn: TurnToAnswer,
): Promise<TurnAnswer> {
  const first = checkReply(turn.reply);
  if (!first.ok || !outlet.mayGo("model")) {
    return nothing;
  }
  const { text } = first;
  const because = await checkThatHolds(database, model, outlet, turn, {
    reply: text,
    toReception: false,
  });
  if (!because) {
    const { said } = await outlet.say(text, { kind: "model", whole: turn.proposed });
    return { said, held: null };
  }
  if (because === "clinical") {
    return nothing;
  }
  const held = { text, because };
  const kept = keptForReception(database, outlet, turn, held);
  return { said: [], held: kept ? held : null };
}

/**
 * Answers with the fixed reply `text`, after the model's words when they go
 * first. The fixed replies say nothing the turn read, so a newer message or a
 * changed appointment does not hold them; the emergency reply goes though a
 * member holds the conversation.
 */
async function fixedAnswer(
  database: Database,
  model: AssistantModel,
  outlet: ReplyOutlet,
  turn: TurnToAnswer,
  text: string,
): Promise<TurnAnswer> {
  const first = repliesFirst(turn) ? await modelFirst(database, model, outlet, turn) : nothing;
  const kind = turn.settled === "emergency" ? "emergency" : "fixed";
  const fixedSaid = outlet.mayGo(kind)
    ? await outlet.say(text, { kind, whole: turn.proposed })
    : { said: [], all: false };
  if (!fixedSaid.all) {
    handOffClosedThrough(database, outlet, turn);
  }
  return { said: [...first.said, ...fixedSaid.said], held: first.held };
}

/**
 * Answers with the model's `text`, once the clinical and code checks pass it
 * and it may still go, read again after the checks and after each typing
 * pause. A reply the clinical check holds goes to the practitioner, who sends
 * or fixes it, and the patient is told the handoff's reply; a handoff to the
 * practitioner opened meanwhile has the conversation already, and the reply
 * is dropped. One a code check holds goes to reception, and the patient is
 * told nothing.
 */
async function modelAnswer(
  database: Database,
  model: AssistantModel,
  outlet: ReplyOutlet,
  turn: TurnToAnswer,
  text: string,
): Promise<TurnAnswer> {
  if (!outlet.mayGo("model")) {
    handOffClosedThrough(database, outlet, turn);
    return nothing;
  }
  const because = await checkThatHolds(database, model, outlet, turn, {
    reply: text,
    toReception: turn.toReception,
  });
  if (!because) {
    const { said, all } = await outlet.say(text, { kind: "model", whole: turn.proposed });
    if (!all) {
      handOffClosedThrough(database, outlet, turn);
    }
    return { said, held: null };
  }
  const held = { text, because };
  if (because !== "clinical") {
    const kept = keptForReception(database, outlet, turn, held);
    return { said: [], held: kept ? held : null };
  }
  const opened = outlet.write(() => openHeldReply(database, turn, text));
  const handoffText = opened && handoffReplyText(turn.rules, opened.practitioner);
  if (!handoffText || !outlet.mayGo("handoffReply")) {
    return { said: [], held };
  }
  const { said } = await outlet.say(handoffText, { kind: "handoffReply", whole: false });
  return { said, held };
}

/**
 * Answers the settled turn through `outlet`: its fixed reply, or the model's,
 * once the fixed checks pass it. Says what went and what a check held; a
 * reply that cannot go hands off a closed window.
 */
export async function answerTurn(
  database: Database,
  model: AssistantModel,
  outlet: ReplyOutlet,
  turn: TurnToAnswer,
): Promise<TurnAnswer> {
  const fixed = fixedReply(turn);
  const words = checkReply(fixed ?? turn.reply);
  if (!words.ok) {
    return nothing;
  }
  return fixed
    ? fixedAnswer(database, model, outlet, turn, words.text)
    : modelAnswer(database, model, outlet, turn, words.text);
}
