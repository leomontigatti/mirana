import { and, eq, lte } from "drizzle-orm";

import type { PhoneReply } from "#/lib/whatsapp-messages.ts";

import { inList } from "#/organization/database.ts";
import type { Database, Writer } from "#/organization/database.ts";
import { returnAfterHours } from "#/organization/personal-replies.ts";
import { answeredByPerson } from "#/organization/turn-retries.ts";
import { conversationWith, linkPatients } from "#/organization/whatsapp-messages.ts";
import { conversation, handoff, whatsappMessage } from "#/organization/whatsapp-schema.ts";

// A reply staff typed on the practice's phone, in the WhatsApp Business app
// beside mirana (ADR-0020 § A reply typed on the phone). Meta echoes it with
// no word of who typed it, so it holds the conversation for the phone, as a
// takeover in the inbox does, and closes only the handoffs any reader may
// answer: those to reception. Its times are Meta's, since Meta may deliver it
// again for days.

const hourMs = 60 * 60_000;

/** The conversation's handoffs to reception opened by `upTo`, closed as answered by `answeredBy`. */
function closeReceptionHandoffs(
  tx: Writer,
  reply: { conversationId: string; upTo: number; answeredBy: string },
) {
  const answered = tx
    .select({ id: handoff.id })
    .from(handoff)
    .where(
      and(
        eq(handoff.conversationId, reply.conversationId),
        eq(handoff.state, "open"),
        eq(handoff.forPractitioner, false),
        lte(handoff.createdAt, reply.upTo),
      ),
    )
    .all();
  if (answered.length === 0) {
    return;
  }
  tx.update(handoff)
    .set({
      state: "closed",
      closedAt: Date.now(),
      heldReply: null,
      heldBecause: null,
      answeredBy: reply.answeredBy,
    })
    .where(
      inList(
        handoff.id,
        answered.map((one) => one.id),
      ),
    )
    .run();
}

/**
 * Has the phone hold the conversation until the return time after `sentAt`,
 * taking it from a member who held it; never earlier than a hold of the
 * phone's already runs, and not at all once that time has passed.
 */
function holdForThePhone(tx: Writer, conversationId: string, sentAt: number) {
  const until = sentAt + returnAfterHours(tx) * hourMs;
  if (until <= Date.now()) {
    return;
  }
  const current = tx
    .select({ heldByPhone: conversation.heldByPhone, heldUntil: conversation.heldUntil })
    .from(conversation)
    .where(eq(conversation.id, conversationId))
    .get();
  if (current?.heldByPhone && current.heldUntil !== null && current.heldUntil >= until) {
    return;
  }
  tx.update(conversation)
    .set({ heldBy: null, heldByPhone: true, heldUntil: until })
    .where(eq(conversation.id, conversationId))
    .run();
}

function storePhoneReply(tx: Writer, reply: PhoneReply) {
  const again = tx
    .select({ id: whatsappMessage.id })
    .from(whatsappMessage)
    .where(eq(whatsappMessage.whatsappId, reply.whatsappId))
    .get();
  if (again) {
    return;
  }
  const conversationId = conversationWith(tx, reply.to);
  linkPatients(tx, conversationId, reply.to);
  const stored = tx
    .insert(whatsappMessage)
    .values({
      conversationId,
      whatsappId: reply.whatsappId,
      direction: "outgoing",
      type: reply.type,
      text: reply.text,
      payload: reply.payload,
      sentAt: reply.sentAt,
      sentFromPhone: true,
    })
    .returning({ id: whatsappMessage.id })
    .get();
  answeredByPerson(tx, conversationId, reply.sentAt);
  closeReceptionHandoffs(tx, { conversationId, upTo: reply.sentAt, answeredBy: stored.id });
  holdForThePhone(tx, conversationId, reply.sentAt);
}

/** Stores the replies typed on the phone, each once by its WhatsApp id, in one transaction. */
export function storePhoneReplies(database: Database, replies: readonly PhoneReply[]) {
  if (replies.length === 0) {
    return;
  }
  database.transaction((tx) => {
    for (const reply of replies) {
      storePhoneReply(tx, reply);
    }
  });
}
