import { and, desc, eq, gt, gte, isNotNull, isNull, ne, or, sql } from "drizzle-orm";

import { inList } from "#/organization/database.ts";
import type { Writer } from "#/organization/database.ts";
import { notifiedPatientOf, notify } from "#/organization/notifications.ts";
import { handoff, whatsappMessage } from "#/organization/whatsapp-schema.ts";

// A person's reply that Meta reports as failed (docs/domain/assistant.md §
// Handoff): it never reached the patient, so the handoffs it closed open
// again, unless one of their kind opened since or the practice's phone
// answered one to reception since, and its writer is told, with
// a link to the conversation. The message keeps its `failed` status, which
// the inbox shows. Called inside the transaction that stores the status.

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
 * Whether the practice's phone answered a handoff to reception opened at
 * `openedAt` in `conversationId`: a reply typed there since, that did not
 * fail. The phone closes no handoff the inbox's reply closed first.
 */
function phoneAnsweredSince(tx: Writer, conversationId: string, openedAt: number) {
  const answered = tx
    .select({ id: whatsappMessage.id })
    .from(whatsappMessage)
    .where(
      and(
        eq(whatsappMessage.conversationId, conversationId),
        eq(whatsappMessage.sentFromPhone, true),
        gte(whatsappMessage.sentAt, openedAt),
        or(isNull(whatsappMessage.status), ne(whatsappMessage.status, "failed")),
      ),
    )
    .get();
  return answered !== undefined;
}

/** The handoffs `reply` left closed: those it answered, and, for the phone's, those to reception a failed inbox reply answered, which the phone's kept closed. */
function closedBy(
  tx: Writer,
  reply: { id: string; conversationId: string; sentFromPhone: boolean },
) {
  const answeredBy = reply.sentFromPhone
    ? or(
        eq(handoff.answeredBy, reply.id),
        and(
          eq(handoff.forPractitioner, false),
          inList(
            handoff.answeredBy,
            tx
              .select({ id: whatsappMessage.id })
              .from(whatsappMessage)
              .where(
                and(
                  eq(whatsappMessage.conversationId, reply.conversationId),
                  isNotNull(whatsappMessage.sentBy),
                  eq(whatsappMessage.status, "failed"),
                ),
              ),
          ),
        ),
      )
    : eq(handoff.answeredBy, reply.id);
  return tx
    .select({
      id: handoff.id,
      forPractitioner: handoff.forPractitioner,
      createdAt: handoff.createdAt,
      answeredBy: handoff.answeredBy,
    })
    .from(handoff)
    .where(
      and(
        eq(handoff.conversationId, reply.conversationId),
        eq(handoff.state, "closed"),
        answeredBy,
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
      sentFromPhone: whatsappMessage.sentFromPhone,
      sentAt: whatsappMessage.sentAt,
    })
    .from(whatsappMessage)
    .where(
      and(
        inList(whatsappMessage.whatsappId, whatsappIds),
        eq(whatsappMessage.direction, "outgoing"),
        eq(whatsappMessage.status, "failed"),
        or(isNotNull(whatsappMessage.sentBy), eq(whatsappMessage.sentFromPhone, true)),
      ),
    )
    // The newest first: its handoff is the one a later handoff of its kind would have replaced.
    .orderBy(desc(whatsappMessage.sentAt), desc(sql`${whatsappMessage}.rowid`))
    .all();
  for (const reply of failed) {
    for (const one of closedBy(tx, reply)) {
      // A handoff of its kind opened since has the conversation already; one
      // to reception the practice's phone answered since is answered.
      const answered =
        !one.forPractitioner && phoneAnsweredSince(tx, reply.conversationId, one.createdAt);
      // A failed phone reply reopens no handoff a newer one of its kind
      // replaced: since the reply, for one it answered, which was open then;
      // since it opened, for one a failed inbox reply answered.
      const replaced =
        reply.sentFromPhone &&
        replacedSince(tx, {
          conversationId: reply.conversationId,
          forPractitioner: one.forPractitioner,
          since: one.answeredBy === reply.id ? reply.sentAt : one.createdAt,
        });
      if (!answered && !replaced && !kindOpen(tx, reply.conversationId, one.forPractitioner)) {
        tx.update(handoff)
          .set({ state: "open", closedAt: null, answeredBy: null })
          .where(eq(handoff.id, one.id))
          .run();
      }
    }
    if (reply.sentBy !== null) {
      notify(tx, [reply.sentBy], {
        kind: "replyFailed",
        conversationId: reply.conversationId,
        patientId: notifiedPatientOf(tx, reply.conversationId),
      });
    }
  }
}
