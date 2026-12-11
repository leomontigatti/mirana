import { and, desc, eq, gt, gte, isNotNull, isNull, ne, or, sql } from "drizzle-orm";

import { splitReply, typingPauseOf } from "#/lib/reply-pacing.ts";

import type { Database } from "#/organization/database.ts";
import type { WhatsappCloud } from "#/organization/whatsapp-cloud.ts";
import type { ReplyKind, ReplyOutlet, Said } from "#/organization/turn-answer.ts";
import { inList } from "#/organization/database.ts";
import { typingPause } from "#/organization/typing-pause.ts";
import { reach, send } from "#/organization/sending.ts";
import { whatsappMessage } from "#/organization/whatsapp-schema.ts";

// How the patient assistant's replies go out on WhatsApp (`assistant.ts`,
// `button-taps.ts`): at a person's pace, typing before each part, and only
// while the number may send. What a settled turn says is `turn-answer.ts`'s;
// the outlet here sends it.

/**
 * Whether the assistant's free-form message may go now (`sending.ts`): no
 * member holds the conversation, its window, read now since the patient may
 * have written during the turn, is open, and the number may send.
 */
export function maySend(database: Database, cloud: WhatsappCloud, conversationId: string) {
  return reach(database, cloud, { conversationId, whoeverHolds: false }).ok;
}

const rowOrder = sql<number>`${whatsappMessage}.rowid`;

/** The newest of the patient's messages `messageIds`: when Meta says they wrote it, when it arrived, and its row; `null` for none. */
function newestOf(database: Database, messageIds: readonly string[]) {
  return (
    database
      .select({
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

/**
 * Whether a person answered the patient's message `after` in
 * `conversationId`, from the inbox or the practice's phone: a reply stored
 * after it, that did not fail, and was written once the patient's message
 * could be read. The phone's reply is stamped by Meta in whole seconds, as the
 * patient's is; the inbox's by mirana, from when its send began, so it
 * answers only a message that had arrived by then. A reply stored before
 * `written_at` existed counts from when it was stored.
 */
function personRepliedAfter(
  database: Database,
  conversationId: string,
  after: { sentAt: number; arrivedAt: number; row: number },
) {
  const replied = database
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
  return replied !== undefined;
}

/** Marks the patient's latest message read and shows them typing; a failure only skips it. */
async function showTyping(database: Database, cloud: WhatsappCloud, conversationId: string) {
  const latest = database
    .select({ whatsappId: whatsappMessage.whatsappId })
    .from(whatsappMessage)
    .where(
      and(
        eq(whatsappMessage.conversationId, conversationId),
        eq(whatsappMessage.direction, "incoming"),
      ),
    )
    .orderBy(desc(whatsappMessage.sentAt))
    .get();
  if (latest) {
    await cloud.showTyping(latest.whatsappId).catch(() => null);
  }
}

/**
 * Sends the assistant's `text` to the conversation's number at a person's
 * pace (docs/domain/assistant.md § Pace): as up to three messages, or whole
 * when it holds a proposal, each after its typing, with no pause for an
 * emergency. `mayGo` is read again
 * after each pause, `maySend` unless the caller checks more: once it fails,
 * the rest does not go. Says the messages that went, and whether every one did.
 */
export async function sendReply(
  database: Database,
  cloud: WhatsappCloud,
  reply: {
    conversationId: string;
    phone: string;
    text: string;
    rulesVersion: number;
    /** The reply holds a proposal, which stays whole in one message. */
    whole?: boolean;
    /** An emergency's reply, which goes without the typing pause and though a member holds the conversation. */
    urgent?: boolean;
    /** Goes though a member holds the conversation, with the typing pause. */
    whoeverHolds?: boolean;
  },
  mayGo = () => maySend(database, cloud, reply.conversationId),
): Promise<Said> {
  const emergency = reply.urgent ?? false;
  const said: string[] = [];
  for (const text of splitReply(reply.text, { whole: reply.whole ?? false })) {
    await showTyping(database, cloud, reply.conversationId);
    if (!emergency) {
      await typingPause(typingPauseOf(text));
    }
    // A send that did not go drops the rest: the patient's messages stay
    // judged, and their next one gets a turn of its own.
    const message = { ...reply, kind: "assistant" as const, text, emergency };
    if (!mayGo() || !(await send(database, cloud, message)).ok) {
      return { said, all: false };
    }
    said.push(text);
  }
  return { said, all: true };
}

/**
 * The outlet a turn's answer (`turn-answer.ts`) reaches the patient through:
 * each reply sent at a person's pace, whether its kind may go read again
 * before each part (an emergency's though a member holds the conversation;
 * any other only while no person answered the patient's messages, the
 * model's by the turn's `mayReply`, the rest while the number may send), and
 * each hold or handoff written at once.
 */
export function whatsappOutlet(
  database: Database,
  cloud: WhatsappCloud,
  turn: {
    conversationId: string;
    phone: string;
    rulesVersion: number;
    /** Whether the model's reply may go now (`assistant.ts`). */
    mayReply: () => boolean;
    /** The patient's messages the turn answers. */
    answering: readonly string[];
  },
): ReplyOutlet {
  const { conversationId } = turn;
  // A person who replied after the patient's messages the turn answers
  // answered them: nothing but an emergency goes, though they gave the
  // conversation back meanwhile. Meta stamps the patient's in whole seconds.
  const answering = newestOf(database, turn.answering);
  const personAnswered = () =>
    answering !== null && personRepliedAfter(database, conversationId, answering);
  const mayGo = (kind: ReplyKind) => {
    if (kind === "emergency") {
      return reach(database, cloud, { conversationId, whoeverHolds: true }).ok;
    }
    if (personAnswered()) {
      return false;
    }
    if (kind === "model") {
      return turn.mayReply();
    }
    return maySend(database, cloud, conversationId);
  };
  return {
    sandbox: false,
    write: (work) => work(),
    personAnswered,
    mayGo,
    say: (text, { kind, whole }) =>
      sendReply(
        database,
        cloud,
        {
          conversationId,
          phone: turn.phone,
          text,
          rulesVersion: turn.rulesVersion,
          whole,
          urgent: kind === "emergency",
        },
        () => mayGo(kind),
      ),
  };
}
