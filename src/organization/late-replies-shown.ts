import { and, asc, eq, lte, sql } from "drizzle-orm";

import { isOneOf } from "#/lib/is-one-of.ts";

import { inList } from "#/organization/database.ts";
import type { Database } from "#/organization/database.ts";
import { lateReply } from "#/organization/late-reply-schema.ts";
import { member } from "#/organization/schema.ts";
import { outboxMessage, whatsappMessage } from "#/organization/whatsapp-schema.ts";

// The late replies (`late-replies.ts`) as the inbox shows them.

/** The states a late reply is shown in: a delivered one is a message, a withdrawn one is gone. */
const shownLateReplyStates = ["waiting", "notDelivered", "unconfirmed"] as const;

/** A late reply as the inbox shows it, while it waits or once it was not delivered or is unconfirmed. */
export interface ShownLateReply {
  id: string;
  /** Its writer, by name. */
  writer: string;
  writtenAt: number;
  state: (typeof shownLateReplyStates)[number];
  /** Whether the reader wrote it, so may withdraw it while it waits. */
  mine: boolean;
  /** Its words, under its writer's name. */
  text: string;
}

/** A late reply its writer withdrew, as the inbox shows it: who and when, never its words. */
export interface WithdrawnReply {
  id: string;
  /** Its writer, by name. */
  writer: string;
  withdrawnAt: number;
}

/**
 * The late replies of `conversationId` their writers withdrew after the
 * reopen template announcing them went, oldest first: the patient was told of
 * a reply, so whoever reads the conversation sees why none came. One withdrawn
 * before that promised nothing, and shows nowhere.
 */
export function withdrawnRepliesShown(
  database: Database,
  conversationId: string,
): WithdrawnReply[] {
  return (
    database
      // A withdrawn reply changes no more, so its last update is its withdrawal.
      .select({ id: lateReply.id, writer: member.name, withdrawnAt: lateReply.updatedAt })
      .from(lateReply)
      .innerJoin(member, eq(member.userId, lateReply.writtenBy))
      .innerJoin(outboxMessage, eq(outboxMessage.id, lateReply.reopenId))
      .innerJoin(whatsappMessage, eq(whatsappMessage.id, outboxMessage.whatsappMessageId))
      .where(
        and(
          eq(lateReply.conversationId, conversationId),
          eq(lateReply.state, "withdrawn"),
          lte(whatsappMessage.sentAt, lateReply.updatedAt),
        ),
      )
      .orderBy(asc(lateReply.updatedAt), asc(sql`${lateReply}.rowid`))
      .all()
  );
}

/**
 * The late replies of `conversationId` not delivered yet, oldest first, as
 * the member `readerId` reads them: a delivered one is a message, a
 * withdrawn one is gone.
 */
export function lateRepliesShown(
  database: Database,
  conversationId: string,
  readerId: string,
): ShownLateReply[] {
  return database
    .select({
      id: lateReply.id,
      writer: member.name,
      writtenBy: lateReply.writtenBy,
      writtenAt: lateReply.createdAt,
      state: lateReply.state,
      text: lateReply.text,
    })
    .from(lateReply)
    .innerJoin(member, eq(member.userId, lateReply.writtenBy))
    .where(
      and(
        eq(lateReply.conversationId, conversationId),
        inList(lateReply.state, [...shownLateReplyStates]),
      ),
    )
    .orderBy(asc(lateReply.createdAt), asc(sql`${lateReply}.rowid`))
    .all()
    .map(({ state, writtenBy, ...one }) => ({
      ...one,
      state: isOneOf(shownLateReplyStates, state) ? state : "notDelivered",
      mine: writtenBy === readerId,
    }));
}
