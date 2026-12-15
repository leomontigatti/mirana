import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import type { ChannelEvent, WhatsappUser } from "@underthing/contract";

import { afterTheWait, scriptedModel } from "#/organization/assistant-model.test-support.ts";
import {
  adminCaller,
  expectOk,
  fakeChannel,
  fakeMeta,
  inStorage,
  setUpTestOrganization,
} from "#/organization/organization.test-support.ts";
import type { OrganizationStub } from "#/organization/organization.test-support.ts";
import { conversation, whatsappMessage } from "#/organization/whatsapp-schema.ts";

// Who a message is from (ADR-0020 § Who a message is from): Meta names a
// WhatsApp user by phone, by a business-scoped user id, or both. A
// conversation is found by the id first, then by the phone; one with no phone
// is a number of no patient's, handed to reception whatever it writes.
vi.mock(import("#/organization/whatsapp-channel.ts"), () => ({
  channelFor: () => fakeChannel,
}));

vi.mock(import("#/organization/assistant-model.ts"), async (original) => ({
  ...(await original()),
  assistantModelFor: () => scriptedModel,
}));

let organization: OrganizationStub;
let organizationId: string;

const phone = "+5493515550123";
const userId = "AR.1234567890";

function user(named: Partial<WhatsappUser>): WhatsappUser {
  return { phone: null, userId: null, username: null, ...named };
}

function message(from: WhatsappUser, text = "Hola"): ChannelEvent {
  return {
    kind: "message",
    whatsappId: `wamid.${crypto.randomUUID()}`,
    from,
    profileName: null,
    sentAt: Date.now(),
    type: "text",
    text,
    payload: "{}",
  };
}

async function deliver(...events: ChannelEvent[]) {
  expectOk(await organization.deliverChannelEvents(events));
}

function conversations() {
  return inStorage(organization, (database) =>
    database
      .select({
        id: conversation.id,
        phone: conversation.phone,
        userId: conversation.userId,
        username: conversation.username,
      })
      .from(conversation)
      .all(),
  );
}

async function openHandoffs() {
  return expectOk(await organization.listOpenHandoffs(adminCaller, {})).handoffs;
}

beforeEach(async () => {
  vi.restoreAllMocks();
  fakeMeta.reset();
  ({ organization, organizationId } = await setUpTestOrganization());
});

describe("a user Meta names by no phone", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    scriptedModel.reset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  /** What went out to anyone, by phone or by user id. */
  function sentAnything() {
    return (
      fakeChannel.textsToUsers.some((sent) => sent.customerId === organizationId) ||
      fakeMeta.requests.length > 0
    );
  }

  it("gets a conversation of their own, handed to reception, which the assistant never answers", async () => {
    await deliver(message(user({ userId, username: "martina.paz" })));
    await afterTheWait(organization);

    expect(await conversations()).toEqual([
      expect.objectContaining({ phone: null, userId, username: "martina.paz" }),
    ]);
    expect(await openHandoffs()).toEqual([
      expect.objectContaining({
        reason: "unknownNumber",
        forPractitioner: false,
        phone: null,
        username: "martina.paz",
      }),
    ]);
    expect(scriptedModel.turns).toEqual([]);
    expect(sentAnything()).toBe(false);
  });

  it("is handed to reception once while its handoff is open, and never answered", async () => {
    await deliver(message(user({ userId })), message(user({ userId }), "¿Hay alguien?"));
    await afterTheWait(organization);

    expect(await openHandoffs()).toHaveLength(1);
    expect(scriptedModel.turns).toEqual([]);
    expect(sentAnything()).toBe(false);
  });

  it("is handed to reception again only once a member holding it gives it back (#597)", async () => {
    await deliver(message(user({ userId })));
    const conversationId = (await conversations())[0]?.id ?? "";
    expectOk(await organization.takeOverConversation(adminCaller, { conversationId }));
    expectOk(await organization.replyToConversation(adminCaller, { conversationId, text: "Hola" }));
    vi.setSystemTime(Date.now() + 60_000);

    await deliver(message(user({ userId }), "¿Hay alguien?"));
    expect(await openHandoffs()).toEqual([]);
    expectOk(await organization.returnConversation(adminCaller, { conversationId }));

    expect(await openHandoffs()).toMatchObject([
      { reason: "unknownNumber", forPractitioner: false },
    ]);
  });

  it("is answered from the inbox by their user id", async () => {
    await deliver(message(user({ userId })));
    const conversationId = (await conversations())[0]?.id ?? "";
    expectOk(await organization.takeOverConversation(adminCaller, { conversationId }));

    expectOk(await organization.replyToConversation(adminCaller, { conversationId, text: "Hola" }));

    expect(fakeChannel.textsToUsers.filter((sent) => sent.customerId === organizationId)).toEqual([
      expect.objectContaining({ userId, text: expect.stringContaining("Hola") }),
    ]);
    expect(fakeMeta.requests).toEqual([]);
  });
});

describe("finding a user's conversation", () => {
  it("finds it by user id first, and fills in the phone the conversation lacked", async () => {
    await deliver(message(user({ userId })));

    await deliver(message(user({ userId, phone })));

    expect(await conversations()).toEqual([expect.objectContaining({ phone, userId })]);
  });

  it("finds it by phone when the user id is new to it, and fills in the id", async () => {
    await deliver(message(user({ phone })));

    await deliver(message(user({ phone, userId })));

    expect(await conversations()).toEqual([expect.objectContaining({ phone, userId })]);
  });

  it("keeps two conversations apart when the phone belongs to another already", async () => {
    await deliver(message(user({ userId })), message(user({ phone })));

    await deliver(message(user({ userId, phone })));

    const stored = await conversations();
    expect(stored).toHaveLength(2);
    expect(stored).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ phone: null, userId }),
        expect.objectContaining({ phone, userId: null }),
      ]),
    );
  });

  it("gives a recycled number's new user a conversation of their own, without the phone", async () => {
    await deliver(message(user({ phone, userId: "AR.previous" })));

    await deliver(message(user({ phone, userId })));

    const stored = await conversations();
    expect(stored).toHaveLength(2);
    expect(stored).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ phone, userId: "AR.previous" }),
        expect.objectContaining({ phone: null, userId }),
      ]),
    );
  });

  it("answers the number's earlier user by their user id once it is recycled, never the phone", async () => {
    await deliver(message(user({ phone, userId: "AR.previous" })));
    await deliver(message(user({ phone, userId })));
    const earlier = (await conversations()).find((one) => one.userId === "AR.previous")?.id ?? "";
    expectOk(await organization.takeOverConversation(adminCaller, { conversationId: earlier }));

    expectOk(
      await organization.replyToConversation(adminCaller, {
        conversationId: earlier,
        text: "Hola",
      }),
    );

    expect(fakeChannel.textsToUsers.filter((sent) => sent.customerId === organizationId)).toEqual([
      expect.objectContaining({ userId: "AR.previous" }),
    ]);
    expect(fakeMeta.textsSent()).toEqual([]);
  });

  it("learns the user id Meta names a reply's recipient by", async () => {
    await deliver(message(user({ phone })));
    const conversationId = (await conversations())[0]?.id ?? "";
    expectOk(await organization.takeOverConversation(adminCaller, { conversationId }));
    vi.spyOn(fakeChannel, "sendText").mockResolvedValueOnce({
      ok: true,
      messageId: "wamid.reply",
      recipient: user({ phone, userId }),
    });

    expectOk(await organization.replyToConversation(adminCaller, { conversationId, text: "Hola" }));
    await deliver(message(user({ userId })));

    expect(await conversations()).toEqual([expect.objectContaining({ phone, userId })]);
  });

  it("stores a reply typed on the phone to a user named by id alone in their conversation", async () => {
    await deliver(message(user({ userId })));

    await deliver({
      kind: "echo",
      whatsappId: "wamid.echo",
      to: user({ userId }),
      sentAt: Date.now(),
      type: "text",
      text: "Te escribo desde el consultorio",
      payload: "{}",
    });

    const conversationId = (await conversations())[0]?.id ?? "";
    const echoed = await inStorage(organization, (database) =>
      database
        .select({ conversationId: whatsappMessage.conversationId })
        .from(whatsappMessage)
        .where(eq(whatsappMessage.whatsappId, "wamid.echo"))
        .get(),
    );
    expect(echoed).toEqual({ conversationId });
  });
});
