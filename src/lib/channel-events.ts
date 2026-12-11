import type { ChannelEvent, EchoedMessage, IncomingMessage } from "@underthing/contract";

import { isOneOf } from "#/lib/is-one-of.ts";
import { whatsappMessageStatuses } from "#/lib/whatsapp-messages.ts";
import type {
  IncomingWhatsappMessage,
  MessageChange,
  PhoneReply,
  RejectedWebhookElement,
  WhatsappEvents,
} from "#/lib/whatsapp-messages.ts";
import { templateStatusOf } from "#/lib/whatsapp-templates.ts";

// The events underthing's channel delivers (ADR-0019), read into what the
// organization's object stores. The contract only adds kinds within a
// version, so a kind mirana does not store is skipped, not refused; the
// coexistence practice's chat history and contacts are skipped unseen
// (ADR-0020 § History and contacts stay out).

/** The channel's word that Meta refused a connection's token (the contract's `TokenRefused`). */
export interface RefusedToken {
  phoneNumberId: string;
  /** The refused connection's `connectedAt`, which tells it from a later signup of the same number. */
  connectedAt: number;
  message: string;
}

/**
 * The number left the channel (`partnerRemoved`: the practice removed mirana,
 * or Meta disconnected it; `accountOffboarded`: a coexistence number left the
 * platform) or came back to it (`accountReconnected`), with Meta's word for why
 * it left and when Meta says it happened (ADR-0020 § Connecting and disconnecting).
 */
export interface ConnectionChange {
  kind: "partnerRemoved" | "accountOffboarded" | "accountReconnected";
  reason: string | null;
  at?: number;
}

/** A delivery's events in the object's terms, and the elements to keep sealed for a person to redrive. */
interface ReadChannelEvents {
  events: WhatsappEvents;
  /** The messages staff typed on the practice's phone (ADR-0020). */
  phoneReplies: PhoneReply[];
  /** The messages edited or deleted on WhatsApp. */
  messageChanges: MessageChange[];
  /** The connections whose token Meta refused. */
  refusedTokens: RefusedToken[];
  /** The number leaving the channel or coming back, in the order delivered. */
  connectionChanges: ConnectionChange[];
  rejected: (RejectedWebhookElement & { key: string })[];
}

/**
 * A message from or to a user Meta named by no phone: kept sealed, the whole
 * event with the user's id, as mirana finds a conversation by phone.
 */
function phonelessRejected(message: IncomingMessage | EchoedMessage) {
  return {
    key: `phoneless:${message.whatsappId}`,
    element: JSON.stringify(message),
    issues: [message.kind === "echo" ? "to.phone" : "from.phone"],
  };
}

/** The webhook fields of a coexistence number's chat history and contacts, which mirana keeps none of, readable or not. */
const keepsNoneOf = new Set(["history", "smb_app_state_sync"]);

function incomingOf(
  message: IncomingMessage & { from: { phone: string } },
): IncomingWhatsappMessage {
  return {
    whatsappId: message.whatsappId,
    from: message.from.phone,
    sentAt: message.sentAt,
    type: message.type,
    text: message.text,
    payload: message.payload,
    ...(message.reactsTo !== undefined && { reactsTo: message.reactsTo }),
    ...(message.repliesTo !== undefined && { repliesTo: message.repliesTo }),
    ...(message.buttonPayload !== undefined && { buttonPayload: message.buttonPayload }),
  };
}

function hasPhone(
  message: IncomingMessage,
): message is IncomingMessage & { from: { phone: string } } {
  return message.from.phone !== null;
}

type Kind = ChannelEvent["kind"];
type EventOf<K extends Kind> = Extract<ChannelEvent, { kind: K }>;

/** How each kind mirana stores is read; a kind not here is skipped. */
type Readers = { [K in Kind]?: (event: EventOf<K>, read: ReadChannelEvents) => void };

const readers: Readers = {
  message(event, { events, rejected }) {
    if (hasPhone(event)) {
      events.messages.push(incomingOf(event));
    } else {
      rejected.push(phonelessRejected(event));
    }
  },
  echo(event, { phoneReplies, rejected }) {
    const { to, kind: _kind, ...reply } = event;
    if (to.phone === null) {
      rejected.push(phonelessRejected(event));
    } else {
      phoneReplies.push({ ...reply, to: to.phone });
    }
  },
  edit(event, { messageChanges }) {
    const { whatsappId, originalId, byBusiness, at, type, text, payload } = event;
    messageChanges.push({
      whatsappId,
      originalId,
      byBusiness,
      at,
      edited: { type, text, payload },
    });
  },
  revoke(event, { messageChanges }) {
    const { whatsappId, originalId, byBusiness, at } = event;
    messageChanges.push({ whatsappId, originalId, byBusiness, at, edited: null });
  },
  // A status mirana does not store, such as `deleted`, is skipped.
  status(event, { events }) {
    if (isOneOf(whatsappMessageStatuses, event.status)) {
      events.statuses.push({ whatsappId: event.whatsappId, status: event.status, at: event.at });
    }
  },
  // An event mirana does not store, such as `FLAGGED`, is skipped.
  templateStatus(event, { events }) {
    const status = templateStatusOf(event.event);
    if (status) {
      const { metaId, reason, at } = event;
      events.templateStatuses.push({ metaId, status, reason, at });
    }
  },
  // A warning of a move still to come changes nothing yet.
  templateCategory(event, { events }) {
    if (event.previousCategory !== null) {
      const { metaId, category, at } = event;
      events.templateCategories.push({ metaId, category, at });
    }
  },
  restricted: (event, { events }) => void events.numberEvents.push(event),
  unrestricted: (event, { events }) => void events.numberEvents.push(event),
  disabled: (event, { events }) => void events.numberEvents.push(event),
  reinstated: (event, { events }) => void events.numberEvents.push(event),
  messagingLimit: (event, { events }) => void events.numberEvents.push(event),
  otherRestrictions: (event, { events }) => void events.numberEvents.push(event),
  tokenRefused(event, { refusedTokens }) {
    const { phoneNumberId, connectedAt, message } = event;
    refusedTokens.push({ phoneNumberId, connectedAt, message });
  },
  partnerRemoved(event, { connectionChanges }) {
    connectionChanges.push({ kind: event.kind, reason: event.reason, at: event.at });
  },
  rejected(event, { rejected }) {
    if (event.field === null || !keepsNoneOf.has(event.field)) {
      rejected.push({ key: event.key, element: event.element, issues: event.issues });
    }
  },
};

function readOne<K extends Kind>(event: EventOf<K>, read: ReadChannelEvents) {
  // `Object.hasOwn`: a kind from a later contract version has no reader.
  if (Object.hasOwn(readers, event.kind)) {
    readers[event.kind]?.(event, read);
  }
}

export function readChannelEvents(delivered: readonly ChannelEvent[]): ReadChannelEvents {
  const read: ReadChannelEvents = {
    events: {
      messages: [],
      statuses: [],
      templateStatuses: [],
      templateCategories: [],
      numberEvents: [],
    },
    phoneReplies: [],
    messageChanges: [],
    refusedTokens: [],
    connectionChanges: [],
    rejected: [],
  };
  for (const event of delivered) {
    // One type holds both kinds, which a reader by kind cannot name.
    if (event.kind === "accountOffboarded" || event.kind === "accountReconnected") {
      read.connectionChanges.push({ kind: event.kind, reason: null, at: event.at });
    } else {
      readOne(event, read);
    }
  }
  return read;
}
