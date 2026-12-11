import type {
  MediaResult,
  MetaError,
  MetaRefusal,
  NotConnected,
  OutcomeUnknown,
  Recipient,
  TemplateDraft,
  WhatsappChannel,
  WhatsappUser,
} from "@underthing/contract";

// The organization's side of WhatsApp: underthing's channel (ADR-0019), reached
// through the Worker's service binding (`whatsapp-channel.ts`), which holds the
// number's token and calls Meta. The object calls it with its own id as the
// channel's customer; its tests give it a fake channel
// (`fake-channel.test-support.ts`). No result carries a token: mirana holds none.

export type { MetaError, TemplateDraft };

/** Why nothing goes from the number: none is connected, or Meta refused its token. */
export type MissingSetting = "notConnected" | "connectionFailed";

/** What the object knows of its own connection, from its copy of the channel's (`whatsapp-connection.ts`). */
export interface ChannelCustomer {
  /** The organization's id, the channel's customer; `null` before the object is set up. */
  customerId(): string | null;
  /** Why nothing goes from the number now, or `null` while it is connected. */
  missingSetting(): MissingSetting | null;
  /** Meta's id for the business account the number belongs to, or `null` while none is known. */
  businessAccountId(): string | null;
  /** The connection the copy holds now; `null` with none. */
  heldConnection(): HeldConnection | null;
  /**
   * The channel answered a call made while the copy held `held` that the
   * number is not connected, or its connection failed: the copy follows it,
   * unless it holds another connection since, or the number left or came back.
   */
  notConnectedAtChannel(reason: NotConnected["reason"], held: HeldConnection | null): void;
}

/** A connection as the copy held it when a call went out. */
export interface HeldConnection {
  /** When it was made, which names it. */
  connectedAt: number;
  /** How many leavings and returns the copy had applied. */
  changesApplied: number;
}

export interface TemplateMessage {
  /** By phone (E.164) for a patient's own messages; by user id for a conversation Meta named one for. */
  to: Recipient;
  templateName: string;
  languageCode: string;
  /** The value of each named variable the template's body uses; none for a body without them. */
  parameters?: { name: string; value: string }[];
  /** The payload of each quick-reply button that carries one, by its place among the template's buttons. */
  buttonPayloads?: { index: number; payload: string }[];
}

/**
 * Meta's id for the message, and Meta's WhatsApp id for the recipient, the
 * number its replies come from; or why it did not go. `outcomeUnknown`: Meta's
 * answer never came, so the message may have gone, and is never sent again as
 * if refused.
 */
export type SendResult =
  /** Meta's id for the message, and the recipient as Meta names them: their replies come from that phone. */
  | { ok: true; messageId: string; recipient: WhatsappUser | null }
  | MetaRefusal
  | NotConnected
  | OutcomeUnknown;

type TemplateCreateResult =
  | { ok: true; templateId: string; status: string }
  | MetaRefusal
  | NotConnected;

type TemplateReadResult =
  | { ok: true; status: string; rejectedReason: string | null }
  | MetaRefusal
  | NotConnected;

export interface WhatsappCloud {
  /** Why nothing goes from the number now, or `null` while it is connected: a send checks it first. */
  missingSetting(): MissingSetting | null;
  /** Meta's id for the business account the number belongs to, or `null` while none is known. */
  businessAccountId(): string | null;
  /** Sends an approved template, with its variables' values. */
  sendTemplate(message: TemplateMessage): Promise<SendResult>;
  /**
   * Sends free-form text, which Meta accepts only inside the conversation
   * window (`src/lib/conversation-window.ts`): by the user id Meta named the
   * person by, or by phone when it named none.
   */
  sendText(message: { to: Recipient; text: string }): Promise<SendResult>;
  /**
   * Marks the patient's message `messageId`, and every earlier one, read, and
   * shows them typing until the next message or 25 seconds.
   */
  showTyping(messageId: string): Promise<{ ok: true } | MetaRefusal | NotConnected>;
  /** Streams the media `mediaId` of a patient's message, all of it or the byte `range` (`bytes=0-1023`). */
  openMedia(mediaId: string, range: string | null): Promise<MediaResult>;
  /** Submits a utility template, with named variables and its quick-reply buttons, for Meta's review. */
  createTemplate(draft: TemplateDraft): Promise<TemplateCreateResult>;
  /** Meta's current verdict on the template `templateId`. */
  readTemplate(templateId: string): Promise<TemplateReadResult>;
  /** The names of every template on the account at Meta, in every language. */
  templateNamesAtMeta(): Promise<{ ok: true; names: string[] } | MetaRefusal | NotConnected>;
}

const notConnected = { ok: false, reason: "notConnected" } as const;

function isNotConnected(answer: unknown): answer is NotConnected {
  return (
    typeof answer === "object" &&
    answer !== null &&
    "reason" in answer &&
    (answer.reason === "notConnected" || answer.reason === "connectionFailed")
  );
}

/**
 * The organization's WhatsApp through `channel`, as `customer`: none while the
 * object has no organization set up, which the channel cannot have connected.
 */
export function whatsappCloudFor(
  channel: WhatsappChannel,
  customer: ChannelCustomer,
): WhatsappCloud {
  async function withCustomer<T>(call: (customerId: string) => Promise<T>) {
    const customerId = customer.customerId();
    if (customerId === null) {
      return notConnected;
    }
    const held = customer.heldConnection();
    const answer = await call(customerId);
    // Otherwise each due message would ask again, the copy still saying connected.
    if (isNotConnected(answer)) {
      customer.notConnectedAtChannel(answer.reason, held);
    }
    return answer;
  }

  async function sent(result: Promise<Awaited<ReturnType<WhatsappChannel["sendText"]>>>) {
    const answer = await result;
    if (!answer.ok) {
      return answer;
    }
    return {
      ok: true,
      messageId: answer.messageId,
      recipient: answer.recipient,
    } as const;
  }

  return {
    missingSetting: () => customer.missingSetting(),
    businessAccountId: () => customer.businessAccountId(),
    sendTemplate: (message) =>
      withCustomer((customerId) => sent(channel.sendTemplate(customerId, message))),
    sendText: ({ to, text }) =>
      withCustomer((customerId) => sent(channel.sendText(customerId, { to, text }))),
    showTyping: (messageId) =>
      withCustomer((customerId) => channel.showTyping(customerId, messageId)),
    openMedia: (mediaId, range) =>
      withCustomer((customerId) => channel.openMedia(customerId, mediaId, range)),
    createTemplate: (draft) =>
      withCustomer((customerId) => channel.createTemplate(customerId, draft)),
    readTemplate: (templateId) =>
      withCustomer((customerId) => channel.readTemplate(customerId, templateId)),
    templateNamesAtMeta: () => withCustomer((customerId) => channel.templateNames(customerId)),
  };
}
