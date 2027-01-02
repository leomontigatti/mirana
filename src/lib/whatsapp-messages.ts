import type { WhatsappUser } from "@underthing/contract";
import * as z from "zod";

import type { TemplateStatus } from "#/lib/whatsapp-templates.ts";

// WhatsApp messages as the organization's object stores them (ADR-0010), in
// the shape the webhook hands them over.

export const whatsappMessageDirections = ["incoming", "outgoing"] as const;

/** What Meta says of an outgoing message, in its own words, in the order they happen. */
export const whatsappMessageStatuses = ["sent", "delivered", "read", "failed"] as const;

export type WhatsappMessageStatus = (typeof whatsappMessageStatuses)[number];

export const messageJudgements = ["forPractitioner", "notForPractitioner"] as const;

export type MessageJudgement = (typeof messageJudgements)[number];

export const mediaTypes = ["image", "document", "video"] as const;

export type MediaType = (typeof mediaTypes)[number];

/** A WhatsApp user Meta named by phone alone, E.164. */
export function userWithPhone(phone: string): WhatsappUser {
  return { phone, userId: null, username: null };
}

export interface IncomingWhatsappMessage {
  /** Meta's message id (`wamid.…`). */
  whatsappId: string;
  /** The sender, by phone (E.164), by Meta's user id, or both (ADR-0020 § Who a message is from). */
  from: WhatsappUser;
  /** When Meta says it was sent, Unix milliseconds. */
  sentAt: number;
  /** Meta's message type: `text`, `image`, `audio`, … */
  type: string;
  /** A text message's body, a reaction's emoji (empty for one taken back) or a tapped button's label; other types keep theirs in `payload`. */
  text: string | null;
  /** The message as Meta sent it, JSON. */
  payload: string;
  /** A reaction's target: the WhatsApp id of the message it reacts to. */
  reactsTo?: string;
  /** The WhatsApp id of the message it answers, when the patient replied to one or tapped its button. */
  repliesTo?: string;
  buttonPayload?: string;
}

/** A message staff typed on the practice's phone, in the WhatsApp Business app beside mirana (ADR-0020). */
export interface PhoneReply {
  whatsappId: string;
  /** The user it went to, by phone, by Meta's user id, or both. */
  to: WhatsappUser;
  /** When Meta says it was sent, Unix milliseconds. */
  sentAt: number;
  type: string;
  text: string | null;
  /** The message as Meta sent it, JSON. */
  payload: string;
}

/**
 * A message edited or deleted on WhatsApp (ADR-0020): by the patient, or by
 * the business on the practice's phone. `edited` is its new content; `null`
 * for a deletion.
 */
export interface MessageChange {
  /** The change's own WhatsApp id. */
  whatsappId: string;
  /** The WhatsApp id of the message it changes. */
  originalId: string;
  byBusiness: boolean;
  /** When Meta says it happened, Unix milliseconds. */
  at: number;
  edited: { type: string; text: string | null; payload: string } | null;
}

export interface WhatsappStatusUpdate {
  whatsappId: string;
  status: WhatsappMessageStatus;
  /** When Meta says it happened, Unix milliseconds. */
  at: number;
}

/**
 * When Meta says an event about a template or the number happened, Unix
 * milliseconds: Meta repeats whole webhook calls, so an older one can arrive
 * after a newer one (`event-times.ts`). None from Meta's own webhook path,
 * whose events apply in the order they arrive.
 */
interface EventTime {
  at?: number;
}

export interface WhatsappTemplateStatusUpdate extends EventTime {
  metaId: string;
  status: TemplateStatus;
  /** Meta's reason for a rejection, such as `INVALID_FORMAT`. */
  reason: string | null;
}

/** What one webhook call carries for one organization. */
export interface WhatsappEvents {
  messages: IncomingWhatsappMessage[];
  statuses: WhatsappStatusUpdate[];
  templateStatuses: WhatsappTemplateStatusUpdate[];
  templateCategories: WhatsappTemplateCategoryUpdate[];
  numberEvents: WhatsappNumberEvent[];
}

/**
 * An element of a signed webhook call mirana could not read, a message or
 * a status, as Meta sent it (JSON), and where its shape broke: Zod's issue
 * paths, keys and indexes with no values.
 */
export interface RejectedWebhookElement {
  element: string;
  issues: string[];
}

export const conversationReferenceSchema = z.object({ conversationId: z.uuid() });

export type ConversationReference = z.input<typeof conversationReferenceSchema>;

export const messageReferenceSchema = conversationReferenceSchema.extend({ messageId: z.uuid() });

export type MessageReference = z.input<typeof messageReferenceSchema>;

export const conversationReadSchema = conversationReferenceSchema.extend({
  /** The messages on the member's screen: one that came since is still unread. */
  messageIds: z.array(z.uuid()),
});

export type ConversationRead = z.input<typeof conversationReadSchema>;

export const conversationPageSize = 25;

export const longestSearch = 200;

/** The most conversations one list shows. */
export const longestList = 10_000;

export const conversationListSchema = z.object({
  /** How many to show, latest first: `Ver más` asks for a page more. */
  limit: z.number().int().positive().max(longestList).default(conversationPageSize),
  query: z.string().trim().max(longestSearch).default(""),
  withHandoff: z.boolean().default(false),
  onlyUnread: z.boolean().default(false),
});

export type ConversationListOptions = z.input<typeof conversationListSchema>;

/**
 * Meta's news about the organization's account or number, as the webhook
 * reads it (`account_update`, `phone_number_quality_update`): business-started
 * messages restricted until a time (`null`, until Meta lifts it) or no longer
 * restricted, the account disabled or reinstated, a new messaging limit, or
 * the restrictions of other kinds in force, each by Meta's word for it
 * (`RESTRICTED_CUSTOMER_INITIATED_MESSAGING`).
 */
export type WhatsappNumberEvent = (
  | { kind: "restricted"; until: number | null }
  | { kind: "unrestricted" }
  | { kind: "disabled" }
  | { kind: "reinstated" }
  | { kind: "messagingLimit"; limit: string }
  | { kind: "otherRestrictions"; restrictions: { type: string; until: number | null }[] }
) &
  EventTime;

/** Meta moved a template to another category, in Meta's word for it (`MARKETING`). */
export interface WhatsappTemplateCategoryUpdate extends EventTime {
  metaId: string;
  category: string;
}
