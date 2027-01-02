import { and, eq, lte } from "drizzle-orm";

import type { PhoneReply } from "#/lib/whatsapp-messages.ts";

import type { Database, Writer } from "#/organization/database.ts";
import { closeAnswered, returnAfterHours } from "#/organization/personal-replies.ts";
import { markReadOnPhone } from "#/organization/unread-messages.ts";
import { messageChange } from "#/organization/webhook-schema.ts";
import {
  conversationWith,
  linkPatients,
  conversationPhone,
} from "#/organization/whatsapp-messages.ts";
import { conversation, handoff, whatsappMessage } from "#/organization/whatsapp-schema.ts";

// A reply staff typed on the practice's phone, in the WhatsApp Business app
// beside mirana (ADR-0020 § A reply typed on the phone). Meta echoes it with
// no word of who typed it, so it holds the conversation for the phone, as a
// takeover in the inbox does, and closes only the handoffs any reader may
// answer: those to reception. The patient's messages stay the assistant's to
// judge, a failed turn's too, so an emergency among them is still answered.
// Its times are Meta's, since Meta may deliver it again for days.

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
  closeAnswered(
    tx,
    answered.map((one) => one.id),
    reply.answeredBy,
  );
}

/**
 * Has the phone hold the conversation until the return time after `sentAt`,
 * taking it from a member who held it; not when a hold already runs as long
 * or longer, as a member's taken after this reply does, nor once that time
 * has passed.
 */
export function holdForThePhone(tx: Writer, conversationId: string, sentAt: number) {
  const until = sentAt + returnAfterHours(tx) * hourMs;
  if (until <= Date.now()) {
    return;
  }
  const current = tx
    .select({
      heldBy: conversation.heldBy,
      heldByPhone: conversation.heldByPhone,
      heldUntil: conversation.heldUntil,
    })
    .from(conversation)
    .where(eq(conversation.id, conversationId))
    .get();
  const runsUntil = current?.heldUntil ?? null;
  // A member's hold ending at the same time began as this reply was typed: the phone's is newer.
  const runsLonger =
    runsUntil !== null &&
    ((current?.heldByPhone === true && runsUntil >= until) ||
      ((current?.heldBy ?? null) !== null && runsUntil > until));
  if (runsLonger) {
    return;
  }
  tx.update(conversation)
    .set({ heldBy: null, heldByPhone: true, heldUntil: until })
    .where(eq(conversation.id, conversationId))
    .run();
}

/** Whether Meta reported `whatsappId` deleted before its echo was stored, so the patient never kept it. */
function deletedAlready(tx: Writer, whatsappId: string) {
  return tx
    .select({ change: messageChange.change })
    .from(messageChange)
    .where(eq(messageChange.originalId, whatsappId))
    .all()
    .some(({ change }) => !change.edited);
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
  const phone = conversationPhone(tx, conversationId);
  if (phone !== null) {
    linkPatients(tx, conversationId, phone);
  }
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
      writtenAt: reply.sentAt,
    })
    .returning({ id: whatsappMessage.id })
    .get();
  // Closing would drop a held reply its deletion cannot give back.
  if (!deletedAlready(tx, reply.whatsappId)) {
    closeReceptionHandoffs(tx, { conversationId, upTo: reply.sentAt, answeredBy: stored.id });
  }
  markReadOnPhone(tx, conversationId, reply.sentAt);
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
