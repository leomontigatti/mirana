import { and, count, countDistinct, eq, exists, gt, isNull, lt, ne, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";

import { reactionType } from "#/lib/reactions.ts";
import { conversationReadSchema } from "#/lib/whatsapp-messages.ts";
import type { ConversationRead } from "#/lib/whatsapp-messages.ts";

import { readerOf } from "#/organization/conversation-access.ts";
import { inList } from "#/organization/database.ts";
import type { Database, Writer } from "#/organization/database.ts";
import type { Acting } from "#/organization/members.ts";
import { conversation, whatsappMessage } from "#/organization/whatsapp-schema.ts";

// What nobody at the practice has read yet (ui: "Sin leer",
// docs/domain/assistant.md § Inbox): a patient's message is read once anyone
// has it on their screen, for everyone, whoever answered it meanwhile, the
// assistant included. Nothing else reads it: not the turn claims, the holds
// nor the handoffs.

// Named apart, so it can sit in a query that joins the messages for something else.
const unseen = alias(whatsappMessage, "unseen");

/** Whether a message is one to read: the patient's, unseen, and with something left to see on its own. */
const isUnread = and(
  // Written out, not bound: only then can the partial index answer it.
  sql`${unseen.direction} = 'incoming'`,
  isNull(unseen.seenAt),
  isNull(unseen.deletedAt),
  ne(unseen.type, reactionType),
);

const unreadHere = and(eq(unseen.conversationId, conversation.id), isUnread);

/** Whether the conversation has an unread message. */
export function withUnread(database: Database): SQL {
  return exists(database.select({ one: unseen.id }).from(unseen).where(unreadHere));
}

/** How many unread messages the conversation has. */
export function unreadCount(database: Database): SQL<number> {
  return sql<number>`(${database.select({ count: count() }).from(unseen).where(unreadHere)})`;
}

/** How many of the conversations `visible` leaves have an unread message. */
export function countUnread(database: Database, visible: SQL | undefined) {
  const counted = database
    .select({ count: countDistinct(unseen.conversationId) })
    .from(unseen)
    .innerJoin(conversation, eq(conversation.id, unseen.conversationId))
    .where(and(isUnread, visible))
    .get();
  return counted?.count ?? 0;
}

/** How many of the conversations `acting` reads have an unread message, for the menu. */
export function countUnreadConversations(database: Database, acting: Acting) {
  return { ok: true, count: countUnread(database, readerOf(database, acting).visible) } as const;
}

/** The conversation's unread messages, by id. */
export function unreadIdsOf(database: Database, conversationId: string) {
  return database
    .select({ id: unseen.id })
    .from(unseen)
    .where(and(eq(unseen.conversationId, conversationId), isUnread))
    .all()
    .map(({ id }) => id);
}

/** Marks as read, for everyone, the messages `acting` has in front of them in a conversation they read. */
export function markConversationRead(database: Database, acting: Acting, input: ConversationRead) {
  const parsed = conversationReadSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, reason: "invalidInput" } as const;
  }
  const { conversationId, messageIds } = parsed.data;
  return database.transaction((tx) => {
    const found = tx
      .select({ id: conversation.id })
      .from(conversation)
      .where(and(eq(conversation.id, conversationId), readerOf(tx, acting).visible))
      .get();
    if (!found) {
      return { ok: false, reason: "notFound" } as const;
    }
    markSeen(tx, conversationId, inList(whatsappMessage.id, messageIds));
    return { ok: true } as const;
  });
}

/**
 * Whoever answers from the practice's phone read there what the patient had sent before. Meta's times
 * are whole seconds: one sent in the same second may have come after, so it stays unread.
 */
export function markReadOnPhone(tx: Writer, conversationId: string, repliedAt: number) {
  markSeen(tx, conversationId, lt(whatsappMessage.sentAt, repliedAt));
}

/**
 * When a message sent at `sentAt` and stored now was read: now, if someone already answered from the
 * practice's phone after it, whose reply can arrive first; `null` while nobody did.
 */
export function readOnArrival(tx: Writer, conversationId: string, sentAt: number) {
  const later = tx
    .select({ id: whatsappMessage.id })
    .from(whatsappMessage)
    .where(
      and(
        eq(whatsappMessage.conversationId, conversationId),
        eq(whatsappMessage.sentFromPhone, true),
        gt(whatsappMessage.sentAt, sentAt),
      ),
    )
    .limit(1)
    .get();
  return later ? Date.now() : null;
}

function markSeen(tx: Writer, conversationId: string, which: SQL) {
  tx.update(whatsappMessage)
    .set({ seenAt: Date.now() })
    .where(
      and(
        eq(whatsappMessage.conversationId, conversationId),
        eq(whatsappMessage.direction, "incoming"),
        isNull(whatsappMessage.seenAt),
        which,
      ),
    )
    .run();
}
