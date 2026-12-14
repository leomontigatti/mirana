import { and, eq, isNotNull, lte, min, or } from "drizzle-orm";

import {
  maxReplyLength,
  personalReplySchema,
  returnTimeSchema,
  withSenderName,
} from "#/lib/conversation-holds.ts";
import type { PersonalReply, ReturnTimeInput } from "#/lib/conversation-holds.ts";
import { present } from "#/lib/present.ts";
import { conversationReferenceSchema } from "#/lib/whatsapp-messages.ts";
import type { ConversationReference } from "#/lib/whatsapp-messages.ts";

import { recordAudit } from "#/organization/audit.ts";
import type { Database, Writer } from "#/organization/database.ts";
import type { WhatsappCloud } from "#/organization/whatsapp-cloud.ts";
import { readerOf } from "#/organization/conversation-access.ts";
import { queueLateReply } from "#/organization/late-replies.ts";
import { returnAfterHours, settleReply } from "#/organization/personal-replies.ts";
import { openWaiting } from "#/organization/waiting-handoffs.ts";
import type { Acting } from "#/organization/members.ts";
import { member } from "#/organization/schema.ts";
import { conversation, inboxSettings } from "#/organization/whatsapp-schema.ts";
import { reach, send } from "#/organization/sending.ts";
import type { SendFailure } from "#/organization/sending.ts";
import type { Job } from "#/organization/jobs.ts";

// Taking a conversation over from the inbox (docs/domain/assistant.md §
// Inbox): anyone who reads a conversation can hold it, at any time, and the
// assistant stays silent in it while they do (`assistant.ts`), still judging
// each message. The holder replies to the patient under their name: inside
// the window it goes at once, after it the reply waits behind the reopen
// template (`late-replies.ts`); a reply that reaches the patient closes the
// open handoffs its writer may answer (`personal-replies.ts`). The conversation goes back to the assistant when the
// holder returns it, or by the object's alarm after the admin's return time,
// with no message: the assistant answers the patient's next one.

const hourMs = 60 * 60_000;

export function saveReturnTime(database: Database, acting: Acting, input: ReturnTimeInput) {
  const parsed = returnTimeSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, reason: "invalidInput" as const };
  }
  const { hours } = parsed.data;
  return database.transaction((tx) => {
    const before = returnAfterHours(tx);
    tx.insert(inboxSettings)
      .values({ id: 1, returnAfterHours: hours })
      .onConflictDoUpdate({
        target: inboxSettings.id,
        set: { returnAfterHours: hours, updatedAt: Date.now() },
      })
      .run();
    recordAudit(tx, acting.userId, {
      action: "update",
      entityType: "inboxSettings",
      entityId: "1",
      patientId: null,
      before: { returnAfterHours: before },
      after: { returnAfterHours: hours },
    });
    return { ok: true as const };
  });
}

/** The conversation `conversationId` when `acting` may read it (`inbox.ts`). */
function readable(database: Writer, acting: Acting, conversationId: string) {
  const reader = readerOf(database, acting);
  const found = database
    .select({
      id: conversation.id,
      phone: conversation.phone,
      heldBy: conversation.heldBy,
      heldByPhone: conversation.heldByPhone,
    })
    .from(conversation)
    .where(and(eq(conversation.id, conversationId), reader.visible))
    .get();
  return found ? { ...found, answerer: reader.answerer } : null;
}

/** Makes `acting` the holder of a conversation they read, taking it from whoever held it. */
export function takeOverConversation(
  database: Database,
  acting: Acting,
  input: ConversationReference,
) {
  const parsed = conversationReferenceSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, reason: "invalidInput" as const };
  }
  return database.transaction((tx) => {
    const found = readable(tx, acting, parsed.data.conversationId);
    if (!found) {
      return { ok: false as const, reason: "notFound" as const };
    }
    const heldUntil = Date.now() + returnAfterHours(tx) * hourMs;
    tx.update(conversation)
      .set({ heldBy: acting.userId, heldByPhone: false, heldUntil })
      .where(eq(conversation.id, found.id))
      .run();
    return { ok: true as const, heldUntil };
  });
}

/**
 * Sends `acting`'s reply to the patient under their name, when they hold the
 * conversation; the open handoffs they may answer close with it (one to the
 * practitioner only for a practitioner who keeps clinical records), and
 * their hold runs the return time again
 * from it. After the window closed the reply is held instead, behind the
 * reopen template (`late-replies.ts`), and goes when the patient answers.
 */
export async function replyToConversation(
  database: Database,
  cloud: WhatsappCloud,
  acting: Acting,
  input: PersonalReply,
) {
  const parsed = personalReplySchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, reason: "invalidInput" as const };
  }
  const { conversationId } = parsed.data;
  const found = readable(database, acting, conversationId);
  if (!found) {
    return { ok: false as const, reason: "notFound" as const };
  }
  if (found.heldBy !== acting.userId) {
    return { ok: false as const, reason: "notHolding" as const };
  }
  const reached = reach(database, cloud, { conversationId, whoeverHolds: true });
  if (!reached.ok && reached.reason === "notConnected") {
    return { ok: false as const, reason: "notConnected" as const };
  }
  const { name } = present(
    database
      .select({ name: member.name })
      .from(member)
      .where(eq(member.userId, acting.userId))
      .get(),
    "The member holding the conversation is a member",
  );
  const text = withSenderName(parsed.data.text, name);
  if (text.length > maxReplyLength) {
    return { ok: false as const, reason: "tooLong" as const };
  }
  if (!reached.ok && reached.reason === "windowClosed") {
    // Held behind the reopen template, which waits out a hold of Meta's like any other.
    const queued = queueLateReply(database, found.answerer, {
      conversationId,
      phone: found.phone,
      text,
    });
    return queued.ok ? { ok: true as const, held: true } : queued;
  }
  if (!reached.ok) {
    return { ok: false as const, reason: "numberHeld" as const };
  }
  const sendingFrom = Date.now();
  const message = {
    kind: "person" as const,
    conversationId,
    text,
    sentBy: acting.userId,
    writtenAt: sendingFrom,
  };
  const sent = await send(database, cloud, message, (tx, stored) => {
    settleReply(tx, { answerer: found.answerer, conversationId, since: sendingFrom }, stored);
  });
  return sent.ok ? { ok: true as const, held: false } : notSent(sent.reason);
}

/** What the member is told of a reply that did not go. */
function notSent(reason: SendFailure["reason"]) {
  // It may have gone: the member is told it might reach the patient twice.
  if (reason === "outcomeUnknown") {
    return { ok: false as const, reason: "sendUnconfirmed" as const };
  }
  // The channel was not reached, or Meta refused it: the member is told and tries again.
  return { ok: false as const, reason: "sendFailed" as const };
}

/**
 * Gives a conversation `acting` or the practice's phone holds back to the
 * assistant, which says nothing until the patient writes again.
 */
export function returnConversation(
  database: Database,
  acting: Acting,
  input: ConversationReference,
) {
  const parsed = conversationReferenceSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, reason: "invalidInput" as const };
  }
  const { conversationId } = parsed.data;
  const found = readable(database, acting, conversationId);
  if (!found) {
    return { ok: false as const, reason: "notFound" as const };
  }
  if (found.heldBy !== acting.userId && !found.heldByPhone) {
    return { ok: false as const, reason: "notHolding" as const };
  }
  database.transaction((tx) => release(tx, conversationId));
  return { ok: true as const };
}

/** Gives the conversation back to the assistant, opening the handoff that waited on the hold. */
function release(tx: Writer, conversationId: string) {
  tx.update(conversation)
    .set({ heldBy: null, heldByPhone: false, heldUntil: null })
    .where(eq(conversation.id, conversationId))
    .run();
  openWaiting(tx, conversationId);
}

/** A conversation a member or the practice's phone holds. */
const held = or(isNotNull(conversation.heldBy), eq(conversation.heldByPhone, true));

/** When the next hold ends, or `null` when nobody holds a conversation. */
function nextReturnAlarm(database: Database): number | null {
  const next = database
    .select({ at: min(conversation.heldUntil) })
    .from(conversation)
    .where(held)
    .get();
  return next?.at ?? null;
}

/**
 * Gives every conversation whose hold ended back to the assistant: the
 * object's alarm. Nothing is sent; the assistant answers the patient's next message.
 */
function returnDueConversations(database: Database) {
  const ended = and(held, lte(conversation.heldUntil, Date.now()));
  database.transaction((tx) => {
    for (const { id } of tx.select({ id: conversation.id }).from(conversation).where(ended).all()) {
      release(tx, id);
    }
  });
}

/** The conversations a member holds, given back to the assistant when the hold ends. */
export const conversationReturnsJob: Job = {
  name: "conversation returns",
  nextDue: (database) => nextReturnAlarm(database),
  run: (database) => returnDueConversations(database),
};
