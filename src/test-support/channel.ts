import type {
  ChannelEvent,
  Delivery,
  EchoedMessage,
  EditedMessage,
  IncomingMessage,
  RevokedMessage,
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

/** `originalId`'s text, edited on WhatsApp to `text` by `user`, or by the business on its phone. */
export function editedText(
  originalId: string,
  text: string,
  user: WhatsappUser,
  { byBusiness = false, at = Date.now() } = {},
): EditedMessage {
  const whatsappId = `wamid.edit-${crypto.randomUUID()}`;
  return {
    kind: "edit",
    whatsappId,
    originalId,
    user,
    byBusiness,
    at,
    type: "text",
    text,
    payload: JSON.stringify({ id: whatsappId, type: "text", text: { body: text } }),
  };
}

/** `originalId` deleted on WhatsApp by `user`, or by the business on its phone. */
export function revoked(
  originalId: string,
  user: WhatsappUser,
  { byBusiness = false, at = Date.now() } = {},
): RevokedMessage {
  return {
    kind: "revoke",
    whatsappId: `wamid.revoke-${crypto.randomUUID()}`,
    originalId,
    user,
    byBusiness,
    at,
  };
}

export function deliveryTo(customerId: string, events: ChannelEvent[]): Delivery {
  return { contractVersion, customerId, events };
}
