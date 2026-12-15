import { and, asc, eq, gt, isNull, ne, or, sql } from "drizzle-orm";

import { isOneOf } from "#/lib/is-one-of.ts";

import { inList } from "#/organization/database.ts";
import type { Database } from "#/organization/database.ts";
import { lateReply } from "#/organization/late-reply-schema.ts";
import { member } from "#/organization/schema.ts";
import { outboxMessage } from "#/organization/whatsapp-schema.ts";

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
 * The late replies of `conversationId` their writers withdrew, oldest first,
 * but for those that promised the patient nothing: withdrawn while the reopen
 * template announcing them had not gone, which withdrawing them dropped.
 * Any other may have reached the patient as that promise, so whoever reads the
 * conversation sees why no reply came: the template went or may have (Meta
 * never said, or took it while the reply was withdrawn), or the patient
 * answered it and the reply waited behind another (`reopenAgain`).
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
      .where(
        and(
          eq(lateReply.conversationId, conversationId),
          eq(lateReply.state, "withdrawn"),
          // Shown unless its first template, queued before it was written, was
          // dropped unsent by the withdrawal: one queued after is `reopenAgain`'s,
          // once the patient had answered the first.
          or(
            ne(outboxMessage.state, "dropped"),
            isNull(outboxMessage.dropReason),
            ne(outboxMessage.dropReason, "replyWithdrawn"),
            gt(outboxMessage.createdAt, lateReply.createdAt),
          ),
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
