import { and, desc, eq, gt, gte, isNotNull, isNull, ne, or, sql } from "drizzle-orm";

import { inList } from "#/organization/database.ts";
import type { Writer } from "#/organization/database.ts";
import { whatsappMessage } from "#/organization/whatsapp-schema.ts";

// Whether a person answered the patient's messages: the assistant's reply to
// them stays unsent (`turn-replies.ts`), and a handoff to reception they call
// for while a person holds the conversation does not open
// (`waiting-handoffs.ts`).

const rowOrder = sql<number>`${whatsappMessage}.rowid`;

/** A patient's message: when Meta says they wrote it, when it arrived, and its row. */
export interface PatientMessageAt {
  id: string;
  sentAt: number;
  arrivedAt: number;
  row: number;
}

/** The newest of the patient's messages `messageIds`; `null` for none. */
export function newestOf(database: Writer, messageIds: readonly string[]) {
  return (
    database
      .select({
        id: whatsappMessage.id,
        sentAt: whatsappMessage.sentAt,
        arrivedAt: whatsappMessage.createdAt,
        row: rowOrder,
      })
      .from(whatsappMessage)
      .where(inList(whatsappMessage.id, [...messageIds]))
      .orderBy(desc(whatsappMessage.sentAt), desc(rowOrder))
      .get() ?? null
  );
}

/** Whether the patient's message `one` came after `other`, in the order `newestOf` reads. */
export function isNewer(one: PatientMessageAt, other: PatientMessageAt) {
  return one.sentAt > other.sentAt || (one.sentAt === other.sentAt && one.row > other.row);
}

/**
 * A person's reply that answered the patient's message `after` in
 * `conversationId`, from the inbox or the practice's phone: one stored after
 * it, that did not fail nor was deleted, and was written once the patient's
 * message could be read. The phone's reply is stamped by Meta in whole
 * seconds, as the patient's is; the inbox's by mirana, from when its send
 * began, so it answers only a message that had arrived by then. A reply
 * stored before `written_at` existed counts from when it was stored.
 */
export function personReplyAfter(
  database: Writer,
  conversationId: string,
  after: PatientMessageAt,
) {
  return database
    .select({ id: whatsappMessage.id })
    .from(whatsappMessage)
    .where(
      and(
        eq(whatsappMessage.conversationId, conversationId),
        or(
          and(
            eq(whatsappMessage.sentFromPhone, true),
            gte(whatsappMessage.writtenAt, after.sentAt),
          ),
          and(
            isNotNull(whatsappMessage.sentBy),
            gte(
              sql`coalesce(${whatsappMessage.writtenAt}, ${whatsappMessage.sentAt})`,
              after.arrivedAt,
            ),
          ),
        ),
        gt(rowOrder, after.row),
        // A reply deleted on WhatsApp answered nothing.
        isNull(whatsappMessage.deletedAt),
        or(isNull(whatsappMessage.status), ne(whatsappMessage.status, "failed")),
      ),
    )
    .get();
}
