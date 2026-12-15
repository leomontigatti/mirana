import { and, eq, isNotNull, lte, min, or } from "drizzle-orm";

import { personalReplySchema, returnTimeSchema } from "#/lib/conversation-holds.ts";
import type { PersonalReply, ReturnTimeInput } from "#/lib/conversation-holds.ts";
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
import { conversation, inboxSettings } from "#/organization/whatsapp-schema.ts";
import { reach, send } from "#/organization/sending.ts";
import type { SendFailure } from "#/organization/sending.ts";
import type { Job } from "#/organization/jobs.ts";

// Taking a conversation over from the inbox (docs/domain/assistant.md §
// Inbox): anyone who reads a conversation can hold it, at any time, and the
// assistant stays silent in it while they do (`assistant.ts`), still judging
// each message. Replying takes it over, from whoever held it once the writer
// agreed to; the reply goes to the patient as written: inside the window at
// once, after it behind the reopen template (`late-replies.ts`); a reply that
// reaches the patient closes the open handoffs its writer may answer
// (`personal-replies.ts`). The conversation goes back to the assistant when the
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
      heldUntil: conversation.heldUntil,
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
    return { ok: true as const, heldUntil: hold(tx, acting, found.id) };
  });
}

/** Makes `acting` the holder of `conversationId` for the return time; says until when. */
function hold(tx: Writer, acting: Acting, conversationId: string) {
  const heldUntil = Date.now() + returnAfterHours(tx) * hourMs;
  tx.update(conversation)
    .set({ heldBy: acting.userId, heldByPhone: false, heldUntil })
    .where(eq(conversation.id, conversationId))
    .run();
  return heldUntil;
}

/**
 * Undoes the hold a reply took (`heldUntil`) when the reply did not go,
 * giving the conversation back to whoever held it before; nothing when
 * anyone, its writer included, changed the hold since.
 */
function undoHold(
  database: Database,
  acting: Acting,
  taken: { conversationId: string; heldUntil: number; before: HeldBefore },
) {
  database.transaction((tx) => {
    const unchanged = tx
      .select({ id: conversation.id })
      .from(conversation)
      .where(
        and(
          eq(conversation.id, taken.conversationId),
          eq(conversation.heldBy, acting.userId),
          eq(conversation.heldUntil, taken.heldUntil),
        ),
      )
      .get();
    if (!unchanged) {
      return;
    }
    const { before } = taken;
    if (before.heldBy === null && !before.heldByPhone) {
      release(tx, taken.conversationId);
      return;
    }
    tx.update(conversation).set(before).where(eq(conversation.id, taken.conversationId)).run();
  });
}

/** Who held a conversation before a reply took it over. */
interface HeldBefore {
  heldBy: string | null;
  heldByPhone: boolean;
  heldUntil: number | null;
}

/**
 * Sends `acting`'s reply to the patient, taking the conversation over with
 * it: from the assistant at once, from another member or the practice's
 * phone only when `takeOver` says the writer agreed to. The open handoffs
 * they may answer close with it (one to the practitioner only for a
 * practitioner who keeps clinical records), and their hold runs the return
 * time again from it. After the window closed the reply is held instead,
 * behind the reopen template (`late-replies.ts`), and goes when the patient
 * answers. A reply that did not go leaves the hold as it found it; one that
 * may have gone keeps it. A second reply to the conversation while one is
 * still sending is refused (`inFlight`).
 */
export async function replyToConversation(
  database: Database,
  cloud: WhatsappCloud,
  inFlight: Set<string>,
  acting: Acting,
  input: PersonalReply,
) {
  const checked = replyable(database, acting, input);
  if (!checked.ok) {
    return checked;
  }
  const { reply } = checked;
  // Each reply takes the hold and may give it back after Meta answers: one at a time per conversation.
  if (inFlight.has(reply.conversationId)) {
    return { ok: false as const, reason: "replySending" as const };
  }
  const reached = reach(database, cloud, {
    conversationId: reply.conversationId,
    whoeverHolds: true,
  });
  if (reached.ok) {
    inFlight.add(reply.conversationId);
    try {
      return await sendTakingOver(database, cloud, acting, reply);
    } finally {
      inFlight.delete(reply.conversationId);
    }
  }
  if (reached.reason === "notConnected") {
    return { ok: false as const, reason: "notConnected" as const };
  }
  if (reached.reason === "windowClosed") {
    return queueTakingOver(database, acting, reply);
  }
  return { ok: false as const, reason: "numberHeld" as const };
}

/** A reply `acting` may write: valid, to a conversation they read, held by nobody else unless they agreed to take it. */
function replyable(database: Database, acting: Acting, input: PersonalReply) {
  const parsed = personalReplySchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, reason: "invalidInput" as const };
  }
  const { conversationId, text, takeOver } = parsed.data;
  const found = readable(database, acting, conversationId);
  if (!found) {
    return { ok: false as const, reason: "notFound" as const };
  }
  const mine = found.heldBy === acting.userId;
  if (!mine && (found.heldBy !== null || found.heldByPhone) && !takeOver) {
    return { ok: false as const, reason: "heldByOther" as const };
  }
  return { ok: true as const, reply: { ...found, conversationId, text, mine } };
}

type Replyable = Extract<ReturnType<typeof replyable>, { ok: true }>["reply"];

/** Holds the reply behind the reopen template, which waits out a hold of Meta's like any other, and takes the conversation with it. */
function queueTakingOver(database: Database, acting: Acting, reply: Replyable) {
  const queued = queueLateReply(database, reply.answerer, reply, (tx) => {
    if (!reply.mine) {
      hold(tx, acting, reply.conversationId);
    }
  });
  return queued.ok ? { ok: true as const, held: true } : queued;
}

/** Sends the reply inside the window, holding the conversation before the send so the assistant is silent while it goes. */
async function sendTakingOver(
  database: Database,
  cloud: WhatsappCloud,
  acting: Acting,
  reply: Replyable,
) {
  const { conversationId } = reply;
  const taken = reply.mine
    ? null
    : {
        conversationId,
        before: {
          heldBy: reply.heldBy,
          heldByPhone: reply.heldByPhone,
          heldUntil: reply.heldUntil,
        },
        heldUntil: database.transaction((tx) => hold(tx, acting, conversationId)),
      };
  const sendingFrom = Date.now();
  const message = {
    kind: "person" as const,
    conversationId,
    text: reply.text,
    sentBy: acting.userId,
    writtenAt: sendingFrom,
  };
  const sent = await send(database, cloud, message, (tx, stored) => {
    settleReply(tx, { answerer: reply.answerer, conversationId, since: sendingFrom }, stored);
  });
  if (sent.ok) {
    return { ok: true as const, held: false };
  }
  if (taken && sent.reason !== "outcomeUnknown") {
    undoHold(database, acting, taken);
  }
  return notSent(sent.reason);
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
