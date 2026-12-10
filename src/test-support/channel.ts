import type {
  ChannelEvent,
  Delivery,
  EchoedMessage,
  IncomingMessage,
  WhatsappUser,
} from "@underthing/contract";
import { contractVersion } from "@underthing/contract";

// The fake of underthing's channel (ADR-0019) on the side that calls mirana:
// contract events as the channel delivers them, for tests that feed the
// organization through `deliverWhatsappEvents`.

/** A WhatsApp user Meta names by phone and by business-scoped id. */
export function whatsappUser(phone: string | null, userId: string | null = null): WhatsappUser {
  return { phone, userId, username: null };
}

/** A text the user `from` sent, at Meta's `sentAt`. */
export function incomingText(
  whatsappId: string,
  text: string,
  from: WhatsappUser = whatsappUser("+5493514440000"),
  sentAt = Date.UTC(2099, 0, 5, 12),
): IncomingMessage {
  return {
    kind: "message",
    whatsappId,
    from,
    profileName: null,
    sentAt,
    type: "text",
    text,
    payload: JSON.stringify({ id: whatsappId, type: "text", text: { body: text } }),
  };
}

/** A text the business typed to `to` in the WhatsApp Business app, at Meta's `sentAt`. */
export function echoedText(
  whatsappId: string,
  text: string,
  to: WhatsappUser,
  sentAt = Date.now(),
): EchoedMessage {
  return {
    kind: "echo",
    whatsappId,
    to,
    sentAt,
    type: "text",
    text,
    payload: JSON.stringify({ id: whatsappId, type: "text", text: { body: text } }),
  };
}

export function deliveryTo(customerId: string, events: ChannelEvent[]): Delivery {
  return { contractVersion, customerId, events };
}
