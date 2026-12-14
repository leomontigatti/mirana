import { and, desc, eq, gt, gte, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";

import { inList } from "#/organization/database.ts";
import type { Writer } from "#/organization/database.ts";
import { notifiedPatientOf, notify } from "#/organization/notifications.ts";
import { notification } from "#/organization/schema.ts";
import { answeredRequest, openRecorded } from "#/organization/waiting-handoffs.ts";
import { handoff, whatsappMessage } from "#/organization/whatsapp-schema.ts";

// A person's reply that Meta reports as failed (docs/domain/assistant.md §
// Handoff): it never reached the patient, so the handoffs it closed open
// again, unless one of their kind is open, or another person's reply written
// since one to reception opened reached the patient, or, for a phone reply, a
// newer one of their kind replaced them; and its writer is told, with a link
// to the conversation. The message keeps its `failed` status, which
// the inbox shows. Called inside the transaction that stores the status. A
// reply deleted on WhatsApp reopens its handoffs the same way, untold.

/** The reply that answered a handoff. */
const answer = alias(whatsappMessage, "answer");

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

/**
 * Whether a newer handoff of `one`'s kind in `conversationId` replaced it:
 * opened after it, and closed no earlier, so not before `one` last closed.
 */
function replaced(
  tx: Writer,
  conversationId: string,
  one: { forPractitioner: boolean; openedAt: number; closedAt: number | null },
) {
  const found = tx
    .select({ id: handoff.id })
    .from(handoff)
    .where(
      and(
        eq(handoff.conversationId, conversationId),
        eq(handoff.forPractitioner, one.forPractitioner),
        gt(handoff.createdAt, one.openedAt),
        gte(handoff.closedAt, one.closedAt ?? 0),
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
        // Deleted on WhatsApp: staff took it back.
        isNull(whatsappMessage.deletedAt),
        gte(sql`coalesce(${whatsappMessage.writtenAt}, ${whatsappMessage.sentAt})`, openedAt),
        or(isNull(whatsappMessage.status), ne(whatsappMessage.status, "failed")),
      ),
    )
    .get();
  return answered !== undefined;
}

/**
 * The handoffs `reply` left closed: those it answered, and those to reception
 * another person's reply that failed or was deleted answered, which `reply`
 * kept closed.
 */
function closedBy(tx: Writer, reply: { id: string; conversationId: string }) {
  const failedReplies = tx
    .select({ id: whatsappMessage.id })
    .from(whatsappMessage)
    .where(
      and(
        eq(whatsappMessage.conversationId, reply.conversationId),
        sentByAPerson,
        or(eq(whatsappMessage.status, "failed"), isNotNull(whatsappMessage.deletedAt)),
      ),
    );
  return (
    tx
      .select({
        id: handoff.id,
        conversationId: handoff.conversationId,
        reason: handoff.reason,
        forPractitioner: handoff.forPractitioner,
        appointmentId: handoff.appointmentId,
        detail: handoff.detail,
        requestMessageId: handoff.requestMessageId,
        firstRequestMessageId: handoff.firstRequestMessageId,
        openedAt: handoff.createdAt,
        closedAt: handoff.closedAt,
        answeredFromPhone: answer.sentFromPhone,
      })
      .from(handoff)
      .innerJoin(answer, eq(answer.id, handoff.answeredBy))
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
      // The newest first: an older one stays closed while a newer one of its kind reopens.
      .orderBy(desc(handoff.createdAt))
      .all()
  );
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
    // The newest first: its handoff reopens, and an older one of its kind stays closed.
    .orderBy(desc(whatsappMessage.sentAt), desc(sql`${whatsappMessage}.rowid`))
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

/** Whether `handoffId`'s recipients were told of it: not one a reply answered before it opened. */
function told(tx: Writer, handoffId: string) {
  const found = tx
    .select({ id: notification.id })
    .from(notification)
    .where(and(eq(notification.kind, "handoff"), eq(notification.handoffId, handoffId)))
    .get();
  return found !== undefined;
}

type ClosedHandoff = ReturnType<typeof closedBy>[number];

/**
 * Whether `one` stays closed. One to reception a person's reply written since
 * it opened answered is answered; one `waiting-handoffs.ts` decided goes by
 * the patient's message it is about. One a phone reply answered, as it
 * answers every handoff to reception open when it went, stays closed once a
 * newer one replaced it, whichever reply's failure looks at it.
 */
function staysClosed(tx: Writer, one: ClosedHandoff) {
  const answered =
    !one.forPractitioner &&
    (one.requestMessageId === null
      ? personAnsweredSince(tx, one.conversationId, one.openedAt)
      : answeredRequest(tx, one.conversationId, one.requestMessageId));
  return (
    answered ||
    (one.answeredFromPhone && replaced(tx, one.conversationId, one)) ||
    kindOpen(tx, one.conversationId, one.forPractitioner)
  );
}

/** Reopens the handoffs `reply`, which never reached the patient, left closed. */
function reopenClosedBy(tx: Writer, reply: { id: string; conversationId: string }) {
  for (const one of closedBy(tx, reply)) {
    if (staysClosed(tx, one)) {
      continue;
    }
    if (one.requestMessageId !== null && !told(tx, one.id)) {
      openRecorded(tx, { ...one, requestMessageId: one.requestMessageId, wanted: one });
      continue;
    }
    tx.update(handoff)
      .set({ state: "open", closedAt: null, answeredBy: null })
      .where(eq(handoff.id, one.id))
      .run();
  }
}

/**
 * Reopens the handoffs a person's reply deleted on WhatsApp left closed, as
 * a failed one's: staff took it back. Called once its deletion is applied;
 * does nothing for any other message.
 */
export function settleDeletedReply(tx: Writer, messageId: string) {
  const deleted = tx
    .select({
      id: whatsappMessage.id,
      conversationId: whatsappMessage.conversationId,
      sentFromPhone: whatsappMessage.sentFromPhone,
    })
    .from(whatsappMessage)
    .where(and(eq(whatsappMessage.id, messageId), sentByAPerson))
    .get();
  if (deleted !== undefined) {
    reopenClosedBy(tx, deleted);
  }
}
