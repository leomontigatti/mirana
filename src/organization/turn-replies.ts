import { and, count, desc, eq, isNotNull, or } from "drizzle-orm";

import { splitReply, typingPauseOf } from "#/lib/reply-pacing.ts";

import type { Database } from "#/organization/database.ts";
import type { WhatsappCloud } from "#/organization/graph-api.ts";
import type { ReplyKind, ReplyOutlet, Said } from "#/organization/turn-answer.ts";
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

/** How many replies people sent in `conversationId`, from the inbox or the practice's phone. */
function personReplies(database: Database, conversationId: string) {
  const row = database
    .select({ count: count() })
    .from(whatsappMessage)
    .where(
      and(
        eq(whatsappMessage.conversationId, conversationId),
        or(isNotNull(whatsappMessage.sentBy), eq(whatsappMessage.sentFromPhone, true)),
      ),
    )
    .get();
  return row?.count ?? 0;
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
 * any other only while no person replied since the outlet opened, the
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
  },
): ReplyOutlet {
  const { conversationId } = turn;
  // A person who replied since the turn settled answered it: the rest does
  // not go, though they gave the conversation back meanwhile.
  const repliedBefore = personReplies(database, conversationId);
  const mayGo = (kind: ReplyKind) => {
    if (kind === "emergency") {
      return reach(database, cloud, { conversationId, whoeverHolds: true }).ok;
    }
    if (personReplies(database, conversationId) !== repliedBefore) {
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
