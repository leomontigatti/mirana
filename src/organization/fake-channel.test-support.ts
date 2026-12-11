import type {
  Connection,
  MetaError,
  NotConnected,
  Recipient,
  SendResult,
  SignupResult,
  TokenRefused,
  WhatsappChannel,
} from "@underthing/contract";

import { fakeMeta } from "#/organization/fake-meta.test-support.ts";
import { graphCloudFor, metaSignupFor } from "#/organization/meta-graph.test-support.ts";
import type { GraphApiSettings, GraphCloud } from "#/organization/meta-graph.test-support.ts";

// underthing's channel faked for the organization object's tests
// (`docs/agents/tdd-db.md`): each call runs Meta's Graph API as the channel
// does, against the fake Meta (`fake-meta.test-support.ts`), so a test still
// reads what reached Meta and chooses Meta's answer. A test file installs it
// with `vi.mock(import("#/organization/whatsapp-channel.ts"), …)`.
//
// A customer that never signed up through it sends from the fake Meta's
// `settings`, the test number every test organization is connected to
// (`setUpTestOrganization`).

interface FakeConnection extends Connection {
  token: string;
}

const notConnected: NotConnected = { ok: false, reason: "notConnected" };

class FakeChannel implements WhatsappChannel {
  #connections = new Map<string, FakeConnection>();
  /** The customers whose test number's token Meta refused. */
  #failedTestNumbers = new Set<string>();
  /** Which customer holds each number and each account, as the channel refuses another the same. */
  #numbers = new Map<string, string>();
  #accounts = new Map<string, string>();
  /** The PIN each number was registered with, which registering it again needs. */
  #pins = new Map<string, string>();
  /** The `tokenRefused` events the channel would deliver, by customer, in order. */
  refusedTokens: { customerId: string; event: TokenRefused }[] = [];
  /** The texts sent to a user by Meta's user id, by customer, in order. */
  textsToUsers: { customerId: string; userId: string; text: string }[] = [];
  /** The templates sent by user id, which Meta's Graph API the fake stands on cannot take. */
  templatesToUsers: { customerId: string; userId: string; templateName: string }[] = [];

  #settingsOf(customerId: string): GraphApiSettings {
    const connection = this.#connections.get(customerId);
    if (connection) {
      return {
        WHATSAPP_ACCESS_TOKEN: connection.token,
        WHATSAPP_PHONE_NUMBER_ID: connection.phoneNumberId,
        WHATSAPP_BUSINESS_ACCOUNT_ID: connection.businessAccountId,
        connectionFailed: connection.state !== "connected",
      };
    }
    const settings = fakeMeta.settings;
    return {
      ...settings,
      connectionFailed: settings.connectionFailed || this.#failedTestNumbers.has(customerId),
    };
  }

  /** The customer's number at Meta, or why it sends nothing. */
  #cloud(customerId: string, needs: "number" | "account"): GraphCloud | NotConnected {
    const settings = this.#settingsOf(customerId);
    if (settings.connectionFailed) {
      return { ok: false, reason: "connectionFailed" };
    }
    const id =
      needs === "number"
        ? settings.WHATSAPP_PHONE_NUMBER_ID
        : settings.WHATSAPP_BUSINESS_ACCOUNT_ID;
    if (!settings.WHATSAPP_ACCESS_TOKEN || !id) {
      return notConnected;
    }
    return graphCloudFor(
      {
        settings: () => settings,
        tokenRefused: (error) => this.#tokenRefused(customerId, settings, error),
      },
      fakeMeta.fetch,
    );
  }

  #tokenRefused(customerId: string, settings: GraphApiSettings, error: MetaError) {
    const connection = this.#connections.get(customerId);
    if (connection) {
      connection.state = "failed";
      connection.failureReason = error.message;
    } else {
      this.#failedTestNumbers.add(customerId);
    }
    this.refusedTokens.push({
      customerId,
      event: {
        kind: "tokenRefused",
        phoneNumberId: settings.WHATSAPP_PHONE_NUMBER_ID ?? "",
        connectedAt: connection?.connectedAt ?? 0,
        code: error.code,
        message: error.message,
      },
    });
  }

  /** A send's answer as the channel gives it: a lost or unreadable answer from Meta is `outcomeUnknown`. */
  async #sent(
    send: () => Promise<{ ok: true; messageId: string; waId: string | null } | SendResult>,
  ): Promise<SendResult> {
    const answer = await send().catch(() => null);
    if (!answer) {
      return { ok: false, reason: "outcomeUnknown" };
    }
    if (!answer.ok || !("waId" in answer)) {
      return answer;
    }
    const phone = answer.waId === null ? null : `+${answer.waId}`;
    return {
      ok: true,
      messageId: answer.messageId,
      recipient: phone === null ? null : { phone, userId: null, username: null },
    };
  }

  signupLaunch() {
    return Promise.resolve(metaSignupFor(fakeMeta.signupSettings, fakeMeta.fetch).launch());
  }

  async finishSignup(
    customerId: string,
    finish: Parameters<WhatsappChannel["finishSignup"]>[1],
  ): Promise<SignupResult> {
    const signup = metaSignupFor(fakeMeta.signupSettings, fakeMeta.fetch);
    if (!signup.launch()) {
      throw new Error("The fake channel misses a signup setting: check signupLaunch() first");
    }
    const { code, businessAccountId } = finish;
    if (malformed(finish)) {
      return { ok: false, reason: "invalidFinish" };
    }
    const phoneNumberId = numberOf(finish);
    if (phoneNumberId === null) {
      // The channel reads the app's number from the account, with the token the code gives.
      const exchanged = await signup.exchangeCode(code);
      return exchanged.ok ? { ok: false, reason: "numberNotInAccount" } : exchanged;
    }
    const taken = this.#taken(customerId, phoneNumberId, businessAccountId);
    if (taken) {
      return { ok: false, reason: taken };
    }
    const exchanged = await signup.exchangeCode(code);
    if (!exchanged.ok) {
      return exchanged;
    }
    const read = await signup.readNumber(exchanged.token, businessAccountId, phoneNumberId);
    if (!read.ok) {
      return read;
    }
    if (!read.number) {
      return { ok: false, reason: "numberNotInAccount" };
    }
    // The WhatsApp Business app's number is registered already: the channel skips it.
    const registered =
      finish.mode === "coexistence"
        ? null
        : await this.#register(signup, exchanged.token, phoneNumberId);
    if (registered && !registered.ok) {
      return registered;
    }
    const subscribed = await signup.subscribeApp(exchanged.token, businessAccountId);
    if (!subscribed.ok) {
      return subscribed;
    }
    this.#release(customerId);
    const connection: FakeConnection = {
      mode: finish.mode,
      phoneNumberId,
      businessAccountId,
      displayNumber: read.number.displayNumber,
      messagingLimit: read.number.messagingLimit,
      state: "connected",
      failureReason: null,
      connectedAt: Date.now(),
      token: exchanged.token,
    };
    this.#connections.set(customerId, connection);
    this.#numbers.set(phoneNumberId, customerId);
    this.#accounts.set(businessAccountId, customerId);
    const { token: _token, ...shown } = connection;
    return { ok: true, connection: shown };
  }

  /** Which of the number and the account another customer holds, if either. */
  #taken(customerId: string, phoneNumberId: string, businessAccountId: string) {
    if ((this.#numbers.get(phoneNumberId) ?? customerId) !== customerId) {
      return "numberTaken";
    }
    return (this.#accounts.get(businessAccountId) ?? customerId) !== customerId
      ? "accountTaken"
      : null;
  }

  async #register(signup: ReturnType<typeof metaSignupFor>, token: string, phoneNumberId: string) {
    const pin = this.#pins.get(phoneNumberId) ?? String(this.#pins.size + 100_000);
    const registered = await signup.registerNumber(token, phoneNumberId, pin);
    if (registered.ok) {
      this.#pins.set(phoneNumberId, pin);
    }
    return registered;
  }

  #release(customerId: string) {
    for (const claims of [this.#numbers, this.#accounts]) {
      for (const [id, holder] of claims) {
        if (holder === customerId) {
          claims.delete(id);
        }
      }
    }
  }

  connection(customerId: string) {
    const connection = this.#connections.get(customerId);
    if (!connection) {
      return Promise.resolve(null);
    }
    const { token: _token, ...shown } = connection;
    return Promise.resolve(shown);
  }

  /** Whether the channel holds a connection of `customerId`'s own, from a signup. */
  holdsConnection(customerId: string) {
    return this.#connections.has(customerId);
  }

  disconnect(customerId: string) {
    this.#connections.delete(customerId);
    this.#release(customerId);
    return Promise.resolve({ ok: true } as const);
  }

  sendTemplate(
    customerId: string,
    { to, ...message }: Parameters<WhatsappChannel["sendTemplate"]>[1],
  ) {
    const cloud = this.#cloud(customerId, "number");
    if (!("sendTemplate" in cloud)) {
      return Promise.resolve(cloud);
    }
    // Meta's Graph API the fake stands on takes a phone; a send by user id is kept here instead.
    if ("userId" in to) {
      this.templatesToUsers.push({
        customerId,
        userId: to.userId,
        templateName: message.templateName,
      });
      return Promise.resolve({
        ok: true,
        messageId: `wamid.${crypto.randomUUID()}`,
        recipient: { phone: null, userId: to.userId, username: null },
      } as const);
    }
    return this.#sent(() => cloud.sendTemplate({ ...message, to: phoneOf(to) }));
  }

  sendText(customerId: string, { to, text }: { to: Recipient; text: string }) {
    const cloud = this.#cloud(customerId, "number");
    if (!("sendText" in cloud)) {
      return Promise.resolve(cloud);
    }
    // Meta's Graph API the fake stands on takes a phone; a send by user id is kept here instead.
    if ("userId" in to) {
      this.textsToUsers.push({ customerId, userId: to.userId, text });
      const recipient = { phone: null, userId: to.userId, username: null };
      return Promise.resolve({
        ok: true,
        messageId: `wamid.${crypto.randomUUID()}`,
        recipient,
      } as const);
    }
    return this.#sent(() => cloud.sendText({ to: phoneOf(to), text }));
  }

  showTyping(customerId: string, messageId: string) {
    const cloud = this.#cloud(customerId, "number");
    return "showTyping" in cloud ? cloud.showTyping(messageId) : Promise.resolve(cloud);
  }

  openMedia(customerId: string, mediaId: string, range: string | null) {
    const cloud = this.#cloud(customerId, "number");
    return "openMedia" in cloud ? cloud.openMedia(mediaId, range) : Promise.resolve(cloud);
  }

  createTemplate(customerId: string, draft: Parameters<WhatsappChannel["createTemplate"]>[1]) {
    const cloud = this.#cloud(customerId, "account");
    return "createTemplate" in cloud ? cloud.createTemplate(draft) : Promise.resolve(cloud);
  }

  readTemplate(customerId: string, templateId: string) {
    const cloud = this.#cloud(customerId, "account");
    return "readTemplate" in cloud ? cloud.readTemplate(templateId) : Promise.resolve(cloud);
  }

  templateNames(customerId: string) {
    const cloud = this.#cloud(customerId, "account");
    return "templateNamesAtMeta" in cloud ? cloud.templateNamesAtMeta() : Promise.resolve(cloud);
  }
}

/** A finish the popup could not have sent: no code, a new number not named, or an account id that is not Meta's. */
function malformed(finish: Parameters<WhatsappChannel["finishSignup"]>[1]) {
  return (
    !finish.code.trim() ||
    (finish.mode === "cloudApi" && finish.phoneNumberId === null) ||
    !/^\d+$/.test(finish.businessAccountId)
  );
}

/**
 * The number a signup connects: the one a new number's finish names, or for
 * the WhatsApp Business app's, whose finish names only the account, the fake
 * Meta's number when the account is its own.
 */
function numberOf(finish: Parameters<WhatsappChannel["finishSignup"]>[1]) {
  if (finish.mode === "cloudApi" || finish.phoneNumberId !== null) {
    return finish.phoneNumberId;
  }
  const { phoneNumberId, businessAccountId } = fakeMeta.signupNumber;
  return finish.businessAccountId === businessAccountId ? phoneNumberId : null;
}

/** The phone a message goes to over Meta's Graph API, which the fake stands on: one by user id is kept apart. */
function phoneOf(to: Recipient) {
  if (!("phone" in to)) {
    throw new Error("The fake channel sends by phone only");
  }
  return to.phone;
}

/** The channel every object test reaches: `vi.mock(import("#/organization/whatsapp-channel.ts"), () => ({ channelFor: () => fakeChannel }))`. */
export const fakeChannel = new FakeChannel();
