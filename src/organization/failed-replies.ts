import { and, eq, gt, gte, isNotNull, isNull, ne, or, sql } from "drizzle-orm";

import { inList } from "#/organization/database.ts";
import type { Writer } from "#/organization/database.ts";
import { notifiedPatientOf, notify } from "#/organization/notifications.ts";
import { handoff, whatsappMessage } from "#/organization/whatsapp-schema.ts";

// A person's reply that Meta reports as failed (docs/domain/assistant.md §
// Handoff): it never reached the patient, so the handoffs it closed open
// again, unless one of their kind opened since, or another person's reply
// written since one to reception opened reached the patient; and its writer
// is told, with a link to the conversation. The message keeps its `failed` status, which
// the inbox shows. Called inside the transaction that stores the status.

const sentByAPerson = and(
  eq(whatsappMessage.direction, "outgoing"),
  or(isNotNull(whatsappMessage.sentBy), eq(whatsappMessage.sentFromPhone, true)),
);

/** Whether a handoff of `forPractitioner`'s kind is open in `conversationId`. */
function kindOpen(tx: Writer, conversationId: string, forPractitioner: boolean) {
  const found = tx
    .select({ id: handoff.id })
    .from(handoff)
    .where(
      and(
        eq(handoff.conversationId, conversationId),
        eq(handoff.state, "open"),
        eq(handoff.forPractitioner, forPractitioner),
      ),
    )
    .get();
  return found !== undefined;
}

/** Whether a handoff of `forPractitioner`'s kind opened in `conversationId` after `since`, which replaced one open then. */
function replacedSince(
  tx: Writer,
  handoffOf: { conversationId: string; forPractitioner: boolean; since: number },
) {
  const found = tx
    .select({ id: handoff.id })
    .from(handoff)
    .where(
      and(
        eq(handoff.conversationId, handoffOf.conversationId),
        eq(handoff.forPractitioner, handoffOf.forPractitioner),
        gt(handoff.createdAt, handoffOf.since),
      ),
    )
    .get();
  return found !== undefined;
}

/**
 * Whether a person's reply, from the inbox or the practice's phone, answered
 * a handoff to reception open since `openedAt` in `conversationId`: one
 * written since that did not fail. A handoff stays closed while one did.
 */
function personAnsweredSince(tx: Writer, conversationId: string, openedAt: number) {
  const answered = tx
    .select({ id: whatsappMessage.id })
    .from(whatsappMessage)
    .where(
      and(
        eq(whatsappMessage.conversationId, conversationId),
        sentByAPerson,
        gte(sql`coalesce(${whatsappMessage.writtenAt}, ${whatsappMessage.sentAt})`, openedAt),
        or(isNull(whatsappMessage.status), ne(whatsappMessage.status, "failed")),
      ),
    )
    .get();
  return answered !== undefined;
}

/**
 * The handoffs `reply` left closed: those it answered, and those to reception
 * another failed person's reply answered, which `reply` kept closed.
 */
function closedBy(tx: Writer, reply: { id: string; conversationId: string }) {
  const failedReplies = tx
    .select({ id: whatsappMessage.id })
    .from(whatsappMessage)
    .where(
      and(
        eq(whatsappMessage.conversationId, reply.conversationId),
        sentByAPerson,
        eq(whatsappMessage.status, "failed"),
      ),
    );
  return tx
    .select({
      id: handoff.id,
      forPractitioner: handoff.forPractitioner,
      openedAt: handoff.createdAt,
    })
    .from(handoff)
    .where(
      and(
        eq(handoff.conversationId, reply.conversationId),
        eq(handoff.state, "closed"),
        or(
          eq(handoff.answeredBy, reply.id),
          and(eq(handoff.forPractitioner, false), inList(handoff.answeredBy, failedReplies)),
        ),
      ),
    )
    .all();
}

/**
 * Reopens the handoffs each failed person's reply among `whatsappIds` left
 * closed, from the inbox or the practice's phone, and notifies the inbox
 * reply's writer: called once a reply's status turns `failed`.
 */
export function settleFailedReplies(tx: Writer, whatsappIds: string[]) {
  const failed = tx
    .select({
      id: whatsappMessage.id,
      conversationId: whatsappMessage.conversationId,
      sentBy: whatsappMessage.sentBy,
    })
    .from(whatsappMessage)
    .where(
      and(
        inList(whatsappMessage.whatsappId, whatsappIds),
        sentByAPerson,
        eq(whatsappMessage.status, "failed"),
      ),
    )
    .all();
  for (const reply of failed) {
    reopenClosedBy(tx, reply);
    if (reply.sentBy !== null) {
      notify(tx, [reply.sentBy], {
        kind: "replyFailed",
        conversationId: reply.conversationId,
        patientId: notifiedPatientOf(tx, reply.conversationId),
      });
    }
  }
}

/** Reopens the handoffs `reply`, which never reached the patient, left closed. */
function reopenClosedBy(tx: Writer, reply: { id: string; conversationId: string }) {
  for (const one of closedBy(tx, reply)) {
    // Counted from when it opened: a handoff of its kind opened since replaced
    // it, and a person's reply written since answered one to reception.
    const answered =
      !one.forPractitioner && personAnsweredSince(tx, reply.conversationId, one.openedAt);
    const replaced = replacedSince(tx, {
      conversationId: reply.conversationId,
      forPractitioner: one.forPractitioner,
      since: one.openedAt,
    });
    if (!answered && !replaced && !kindOpen(tx, reply.conversationId, one.forPractitioner)) {
      tx.update(handoff)
        .set({ state: "open", closedAt: null, answeredBy: null })
        .where(eq(handoff.id, one.id))
        .run();
    }
  }
}
