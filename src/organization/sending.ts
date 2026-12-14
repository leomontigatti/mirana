import type { WhatsappUser } from "@underthing/contract";

import { isWindowOpen } from "#/lib/conversation-window.ts";
import { errorClass, log } from "#/lib/log.ts";

import type { Database, Writer } from "#/organization/database.ts";
import { settleFailedReplies } from "#/organization/failed-replies.ts";
import type {
  MetaError,
  SendResult,
  TemplateMessage,
  WhatsappCloud,
} from "#/organization/whatsapp-cloud.ts";
import { activeHold, holdOnRefusal } from "#/organization/whatsapp-limits.ts";
import { isHeld } from "#/organization/held.ts";
import {
  conversationWith,
  fillIn,
  recipientOf,
  storeOutgoing,
  whileSending,
} from "#/organization/whatsapp-messages.ts";
import { lastIncomingAt } from "#/organization/last-incoming.ts";

// How a message leaves the organization's number (docs/domain/messages.md §
// When Meta limits the number): whether it may go now, the call to Meta, the
// hold a limit on the number sets, and the stored message, with any status
// Meta reported before its send returned. The only caller of Meta's sends:
// each sender keeps only what each outcome means for it.

/** A message to send: the assistant's, a person's from the inbox or a late reply, or a template. */
export type OutgoingMessage =
  | {
      kind: "assistant";
      conversationId: string;
      text: string;
      /** The communication rules' version it was written under. */
      rulesVersion: number;
      /** The emergency reply, which goes though a member holds the conversation. */
      emergency: boolean;
      /** Goes though a member holds the conversation: the answer to a patient's tap (ADR-0014). */
      whoeverHolds?: boolean;
    }
  | {
      kind: "person";
      conversationId: string;
      text: string;
      sentBy: string;
      /** When it was written: the send began, or the late reply was. */
      writtenAt: number;
    }
  | { kind: "template"; template: TemplateMessage; text: string };

/** Why a message may not go now. */
type Unreachable =
  | { ok: false; reason: "notConnected" | "windowClosed" | "conversationHeld" }
  | { ok: false; reason: "numberHeld"; until: number | null };

export type Reach = { ok: true } | Unreachable;

/**
 * Why a send did not go: it could not go now, the channel was not reached,
 * Meta's answer never came (`outcomeUnknown`: it may have gone, so it is never
 * sent again as if refused), or Meta refused it.
 */
export type SendFailure =
  | Unreachable
  | { ok: false; reason: "notReached" }
  | { ok: false; reason: "outcomeUnknown" }
  /** Refused for a limit on the number, which is now held. */
  | { ok: false; reason: "limited" }
  | { ok: false; reason: "refused"; metaError: MetaError };

/** The stored outgoing message, by its id and Meta's. */
export interface Sent {
  id: string;
  whatsappId: string;
}

/**
 * Whether the number may send now: Meta's settings are complete and no hold
 * of Meta's keeps it from sending. With a conversation, whether a free-form
 * message may reach it too: its window is open and, unless `whoeverHolds`, no
 * member holds it.
 */
export function reach(
  database: Writer,
  cloud: WhatsappCloud,
  to?: { conversationId: string; whoeverHolds: boolean },
): Reach {
  if (to && !to.whoeverHolds && isHeld(database, to.conversationId)) {
    return { ok: false, reason: "conversationHeld" };
  }
  if (cloud.missingSetting()) {
    return { ok: false, reason: "notConnected" };
  }
  const now = Date.now();
  if (to && !isWindowOpen(lastIncomingAt(database, to.conversationId), now)) {
    return { ok: false, reason: "windowClosed" };
  }
  const hold = activeHold(database, now);
  return hold ? { ok: false, reason: "numberHeld", until: hold.until } : { ok: true };
}

function reachOf(database: Writer, cloud: WhatsappCloud, message: OutgoingMessage) {
  if (message.kind === "template") {
    return reach(database, cloud);
  }
  const whoeverHolds =
    message.kind === "person" || message.emergency || message.whoeverHolds === true;
  return reach(database, cloud, { conversationId: message.conversationId, whoeverHolds });
}

function callMeta(
  database: Database,
  cloud: WhatsappCloud,
  message: OutgoingMessage,
): Promise<SendResult> {
  return message.kind === "template"
    ? cloud.sendTemplate(message.template)
    : cloud.sendText({ to: recipientOf(database, message.conversationId), text: message.text });
}

/**
 * The conversation a sent message is stored in: a template's, by the
 * recipient as Meta names them, since their replies come from that phone; a
 * reply's, its own.
 */
function conversationOf(
  tx: Writer,
  message: OutgoingMessage,
  recipient: WhatsappUser | null,
): string {
  if (message.kind !== "template") {
    // Meta names whom it went to: the conversation learns the phone or the id it lacked.
    fillIn(tx, message.conversationId, recipient);
    return message.conversationId;
  }
  const { to } = message.template;
  return conversationWith(tx, {
    phone: recipient?.phone ?? ("phone" in to ? to.phone : null),
    userId: recipient?.userId ?? ("userId" in to ? to.userId : null),
  });
}

function storedAs(message: OutgoingMessage, accepted: { messageId: string }) {
  if (message.kind === "template") {
    const { template } = message;
    return {
      whatsappId: accepted.messageId,
      type: "template",
      text: message.text,
      payload: JSON.stringify({
        template: template.templateName,
        language: template.languageCode,
        parameters: template.parameters,
      }),
    };
  }
  return {
    whatsappId: accepted.messageId,
    type: "text",
    text: message.text,
    payload: JSON.stringify({ text: message.text }),
    ...(message.kind === "assistant"
      ? { rulesVersion: message.rulesVersion }
      : { sentBy: message.sentBy, writtenAt: message.writtenAt }),
  };
}

/**
 * Sends `message` if it may go now, read again here, and stores it once Meta
 * accepts it; `settle` makes the sender's own writes in the transaction that
 * stores it. A refusal for a limit on the number holds the number first.
 */
export async function send(
  database: Database,
  cloud: WhatsappCloud,
  message: OutgoingMessage,
  settle?: (tx: Writer, sent: Sent) => void,
): Promise<{ ok: true; sent: Sent } | SendFailure> {
  const reached = reachOf(database, cloud, message);
  if (!reached.ok) {
    return reached;
  }
  const answer = await whileSending(database, () => callMeta(database, cloud, message)).catch(
    (error: unknown) => {
      log.error("whatsapp-send", "send to Meta threw", {
        conversationId: message.kind === "template" ? null : message.conversationId,
        error: errorClass(error),
      });
      return null;
    },
  );
  if (!answer) {
    return { ok: false, reason: "notReached" };
  }
  if (!answer.ok && answer.reason !== "metaRefused") {
    // The channel's copy of the connection changed before the object's did.
    return answer.reason === "outcomeUnknown" ? answer : { ok: false, reason: "notConnected" };
  }
  if (!answer.ok) {
    return holdOnRefusal(database, answer.metaError)
      ? { ok: false, reason: "limited" }
      : { ok: false, reason: "refused", metaError: answer.metaError };
  }
  const sent = database.transaction((tx) => {
    const stored = storeOutgoing(database, tx, {
      conversationId: conversationOf(tx, message, answer.recipient),
      ...storedAs(message, answer),
    });
    const one = { id: stored.id, whatsappId: answer.messageId };
    settle?.(tx, one);
    // Meta may have reported a person's reply failed before its send returned.
    settleFailedReplies(tx, [answer.messageId]);
    return one;
  });
  return { ok: true, sent };
}
