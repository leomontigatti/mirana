import { eq } from "drizzle-orm";

import { isWindowOpen } from "#/lib/conversation-window.ts";
import { present } from "#/lib/present.ts";
import type { WaitingHandoff } from "#/lib/handoffs.ts";

import type { Writer } from "#/organization/database.ts";
import {
  addMediaToOpen,
  coveredByOpen,
  openHandoff,
  recordAnsweredHandoff,
  sendHandoff,
} from "#/organization/handoffs.ts";
import type { HandoffWanted } from "#/organization/handoffs.ts";
import { isHeld } from "#/organization/held.ts";
import { lastIncomingAt } from "#/organization/last-incoming.ts";
import { isNewer, newestOf, personReplyAfter } from "#/organization/person-answers.ts";
import type { PatientMessageAt } from "#/organization/person-answers.ts";
import { conversation, handoff, handoffRecipient } from "#/organization/whatsapp-schema.ts";

// A handoff to reception the patient's messages call for while a person
// holds the conversation (docs/domain/assistant.md § Inbox, #597): the person
// holding it is answering the patient, so it waits instead of opening, and is
// decided when the hold ends. A person's reply after the request
// (`person-answers.ts`) answered it; otherwise it opens then, so a request
// nobody answered still reaches reception.

/** The newest of the patient's messages `messageIds`, which a handoff is about. */
function newestAsked(tx: Writer, messageIds: readonly string[]) {
  return present(newestOf(tx, messageIds), "A handoff is about a stored message");
}

/** The handoff waiting on `conversationId`'s hold; `null` for none. */
function waitingOn(tx: Writer, conversationId: string) {
  const found = tx
    .select({ waiting: conversation.waitingHandoff })
    .from(conversation)
    .where(eq(conversation.id, conversationId))
    .get();
  return found?.waiting ?? null;
}

function setWaiting(tx: Writer, conversationId: string, waiting: WaitingHandoff | null) {
  tx.update(conversation)
    .set({ waitingHandoff: waiting })
    .where(eq(conversation.id, conversationId))
    .run();
}

/**
 * Keeps the handoff to reception `request` waiting on `conversationId`'s
 * hold, with any already waiting, as an open one takes a later request: the
 * older request says what it is about, with the media of both, and the newer
 * one is the one a reply must come after.
 */
function wait(tx: Writer, conversationId: string, request: WaitingHandoff) {
  const earlier = waitingOn(tx, conversationId);
  if (!earlier) {
    setWaiting(tx, conversationId, request);
    return;
  }
  // Meta may deliver an older message late.
  const laterFirst = isNewer(
    newestAsked(tx, [earlier.messageId]),
    newestAsked(tx, [request.messageId]),
  );
  const [older, newer] = laterFirst ? [request, earlier] : [earlier, request];
  const media = [...new Set([...(older.detail?.media ?? []), ...(newer.detail?.media ?? [])])];
  setWaiting(tx, conversationId, {
    ...older,
    detail:
      media.length > 0
        ? { ...(older.detail ?? { refused: null, applied: [] }), media }
        : older.detail,
    messageId: newer.messageId,
  });
}

/**
 * Opens the handoff to reception `wanted`, about the patient's messages
 * `messageIds`, unless a person's reply after the newest answered it (a hold
 * that ended while the model read them); or, while a person holds the
 * conversation, keeps it waiting on the hold.
 */
export function openOrWait(
  tx: Writer,
  conversationId: string,
  wanted: HandoffWanted,
  messageIds: readonly string[],
) {
  const newest = newestAsked(tx, messageIds);
  if (!isHeld(tx, conversationId)) {
    return openUnlessAnswered(tx, conversationId, wanted, { after: newest, opensAt: Date.now() });
  }
  wait(tx, conversationId, {
    reason: wanted.reason,
    appointmentId: wanted.appointmentId,
    detail: wanted.detail ?? null,
    messageId: newest.id,
  });
  return null;
}

/**
 * Decides the handoff waiting on `conversationId`'s hold, which just ended:
 * opens it, as of the request, unless the open handoffs cover it, where its
 * media join the open one.
 */
export function openWaiting(tx: Writer, conversationId: string) {
  const waiting = waitingOn(tx, conversationId);
  if (!waiting) {
    return;
  }
  setWaiting(tx, conversationId, null);
  const wanted: HandoffWanted = {
    reason: waiting.reason,
    forPractitioner: false,
    appointmentId: waiting.appointmentId,
    detail: waiting.detail,
  };
  if (coveredByOpen(tx, conversationId, wanted)) {
    addMediaToOpen(tx, conversationId, waiting.detail?.media ?? []);
    return;
  }
  const after = newestAsked(tx, [waiting.messageId]);
  openUnlessAnswered(tx, conversationId, wanted, { after, opensAt: after.sentAt });
}

/**
 * Opens `wanted` as of `opensAt`, or records it closed, as of the patient's
 * message `after`, by the person's reply that answered it, so it opens if
 * that reply fails or is deleted (`openRecorded`).
 */
function openUnlessAnswered(
  tx: Writer,
  conversationId: string,
  wanted: HandoffWanted,
  at: { after: PatientMessageAt; opensAt: number },
) {
  const answer = personReplyAfter(tx, conversationId, at.after);
  if (answer) {
    recordAnsweredHandoff(tx, conversationId, wanted, {
      answeredBy: answer.id,
      requestMessageId: at.after.id,
      openedAt: at.after.sentAt,
    });
    return null;
  }
  return openHandoff(tx, conversationId, wanted, at.opensAt);
}

/** Whether a person's reply after the patient's message `requestMessageId` answered it. */
export function answeredRequest(tx: Writer, conversationId: string, requestMessageId: string) {
  return personReplyAfter(tx, conversationId, newestAsked(tx, [requestMessageId])) !== undefined;
}

/**
 * Opens the handoff `recorded`, which a reply answered before it ever opened
 * and that reply failed or was deleted: told now, to whoever it goes to now,
 * and counting down as one opened now would. While a person holds the
 * conversation again, it waits on that hold instead.
 */
export function openRecorded(
  tx: Writer,
  recorded: {
    id: string;
    conversationId: string;
    requestMessageId: string;
    wanted: HandoffWanted;
  },
) {
  const { id, conversationId, wanted } = recorded;
  tx.delete(handoffRecipient).where(eq(handoffRecipient.handoffId, id)).run();
  if (isHeld(tx, conversationId)) {
    tx.delete(handoff).where(eq(handoff.id, id)).run();
    wait(tx, conversationId, {
      reason: wanted.reason,
      appointmentId: wanted.appointmentId,
      detail: wanted.detail ?? null,
      messageId: recorded.requestMessageId,
    });
    return;
  }
  tx.update(handoff)
    .set({
      state: "open",
      closedAt: null,
      answeredBy: null,
      requestMessageId: null,
      countsDown: isWindowOpen(lastIncomingAt(tx, conversationId), Date.now()),
    })
    .where(eq(handoff.id, id))
    .run();
  sendHandoff(tx, id, wanted);
}
