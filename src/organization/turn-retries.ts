import { and, eq, gt, gte, isNotNull, isNull, lte, sql } from "drizzle-orm";

import { windowClosesAt } from "#/lib/conversation-window.ts";
import { present } from "#/lib/present.ts";
import { retryAt } from "#/lib/turn-retries.ts";

import { inList } from "#/organization/database.ts";
import type { Database, Writer } from "#/organization/database.ts";
import { addsToOpen, openHandoffsOf } from "#/organization/handoffs.ts";
import type { HandoffWanted } from "#/organization/handoffs.ts";
import { conversation, proposal, whatsappMessage } from "#/organization/whatsapp-schema.ts";
import { lastIncomingAt } from "#/organization/last-incoming.ts";
import { openOrWait } from "#/organization/waiting-handoffs.ts";

// A turn the model could not read (docs/domain/assistant.md § The conversation
// window): the patient's messages stay unjudged and unanswered, and the turn
// runs again from the alarm, each time a little later, while the window is
// open. Still unread at the hand-off time, they go to reception, which reads
// them, and are stored as judged: a person answers them, and no later turn
// reads them again as new. So are those a person answered meanwhile, by a
// reply or by closing a handoff. No code reads them in the model's place.

/**
 * Whether the turn that started at `startedAt` accepted a proposal before the
 * model failed: the change is made, and a retry would read the patient's
 * words again against the appointments it left, acting on them twice.
 */
function changedSince(database: Database, conversationId: string, startedAt: number) {
  const accepted = database
    .select({ id: proposal.id })
    .from(proposal)
    .where(and(eq(proposal.conversationId, conversationId), gte(proposal.acceptedAt, startedAt)))
    .get();
  return accepted !== undefined;
}

/**
 * Settles a turn the model could not read, whose unread messages are
 * `messageIds`: sets its retry, or past the hand-off time, or once the turn
 * made a change, opens the handoff to reception, about `appointmentId` when
 * it has one, and stops retrying until the patient writes again. A wait a newer message set while the model ran is kept.
 */
export function retryOrHandOff(
  database: Database,
  turn: {
    conversationId: string;
    messageIds: string[];
    appointmentId: string | null;
    startedAt: number;
  },
) {
  const { conversationId, appointmentId } = turn;
  const now = Date.now();
  const changed = changedSince(database, conversationId, turn.startedAt);
  database.transaction((tx) => {
    // Its messages all deleted while the model ran, and nothing changed: nothing is left to read, or to hand off.
    const left = tx
      .select({ id: whatsappMessage.id })
      .from(whatsappMessage)
      .where(and(inList(whatsappMessage.id, turn.messageIds), isNull(whatsappMessage.deletedAt)))
      .get();
    if (!left && !changed) {
      tx.update(conversation)
        .set({ failedTurns: 0 })
        .where(eq(conversation.id, conversationId))
        .run();
      return;
    }
    const { failedTurns } = present(
      tx
        .select({ failedTurns: conversation.failedTurns })
        .from(conversation)
        .where(eq(conversation.id, conversationId))
        .get(),
      "A turn's conversation is stored",
    );
    const closesAt = windowClosesAt(lastIncomingAt(tx, conversationId)) ?? now;
    const retry = changed ? null : retryAt(failedTurns, now, closesAt);
    if (retry !== null) {
      tx.update(conversation)
        .set({
          failedTurns: failedTurns + 1,
          assistantDueAt: sql`coalesce(${conversation.assistantDueAt}, ${retry})`,
        })
        .where(eq(conversation.id, conversationId))
        .run();
      return;
    }
    const wanted: HandoffWanted = {
      reason: "modelUnavailable",
      forPractitioner: false,
      appointmentId,
    };
    if (addsToOpen(openHandoffsOf(tx, conversationId), wanted)) {
      openOrWait(tx, conversationId, wanted, turn.messageIds);
    }
    tx.update(whatsappMessage)
      .set({ judgement: "notForPractitioner" })
      .where(and(inList(whatsappMessage.id, turn.messageIds), isNull(whatsappMessage.judgement)))
      .run();
    tx.update(conversation)
      .set({ failedTurns: 0 })
      .where(eq(conversation.id, conversationId))
      .run();
  });
}

export function clearFailedTurns(database: Database, conversationId: string) {
  database
    .update(conversation)
    .set({ failedTurns: 0 })
    .where(eq(conversation.id, conversationId))
    .run();
}

/**
 * Stores as judged the messages of `conversationId` the model could not
 * read, sent up to `upTo`, once a person answered them, by a reply or by
 * closing a handoff, and stops their retry: a retry
 * would read them as new after that answer, and act on them twice. Only
 * while the model is failing: a message waiting for its first turn is still
 * the assistant's to judge.
 */
export function answeredByPerson(tx: Writer, conversationId: string, upTo: number) {
  const failing = tx
    .update(conversation)
    .set({ failedTurns: 0 })
    .where(and(eq(conversation.id, conversationId), gt(conversation.failedTurns, 0)))
    .returning({ id: conversation.id })
    .get();
  if (!failing) {
    return;
  }
  const unread = and(
    eq(whatsappMessage.conversationId, conversationId),
    eq(whatsappMessage.direction, "incoming"),
    isNull(whatsappMessage.judgement),
  );
  tx.update(whatsappMessage)
    .set({ judgement: "notForPractitioner" })
    .where(and(unread, lte(whatsappMessage.sentAt, upTo)))
    .run();
  const stillUnread = tx
    .select({ id: whatsappMessage.id })
    .from(whatsappMessage)
    .where(unread)
    .get();
  if (!stillUnread) {
    tx.update(conversation)
      .set({ assistantDueAt: null })
      .where(eq(conversation.id, conversationId))
      .run();
  }
}

/**
 * Whether a person answered any of `messageIds` while a turn reading them
 * ran (`answeredByPerson`): the turn then acts on nothing and says nothing,
 * since its words were answered after it read them. A message among them
 * newer than the answer waits for a turn of its own (`turnForTheRest`).
 * One the patient deleted meanwhile was answered by nobody: the turn goes on.
 */
export function answeredMeanwhile(database: Writer, messageIds: string[]) {
  const judged = database
    .select({ id: whatsappMessage.id })
    .from(whatsappMessage)
    .where(
      and(
        inList(whatsappMessage.id, messageIds),
        isNotNull(whatsappMessage.judgement),
        isNull(whatsappMessage.deletedAt),
      ),
    )
    .get();
  return judged !== undefined;
}

/**
 * Sets a turn for the messages of `conversationId` still unjudged when a
 * turn that read them stopped because a person answered older words
 * meanwhile: the running turn had claimed the wait. A wait a newer message
 * set is kept.
 */
export function turnForTheRest(database: Writer, conversationId: string) {
  const unjudged = database
    .select({ id: whatsappMessage.id })
    .from(whatsappMessage)
    .where(
      and(
        eq(whatsappMessage.conversationId, conversationId),
        eq(whatsappMessage.direction, "incoming"),
        isNull(whatsappMessage.judgement),
      ),
    )
    .get();
  if (!unjudged) {
    return;
  }
  database
    .update(conversation)
    .set({ assistantDueAt: sql`coalesce(${conversation.assistantDueAt}, ${Date.now()})` })
    .where(eq(conversation.id, conversationId))
    .run();
}
