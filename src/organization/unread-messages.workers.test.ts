import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { reactionType } from "#/lib/reactions.ts";
import { userWithPhone } from "#/lib/whatsapp-messages.ts";
import type { IncomingWhatsappMessage } from "#/lib/whatsapp-messages.ts";

import {
  addRefusedAdmin,
  adminCaller,
  expectOk,
  fakeChannel,
  fakeMeta,
  inStorage,
  setUpBookingWorld,
} from "#/organization/organization.test-support.ts";
import { handoff, handoffRecipient } from "#/organization/whatsapp-schema.ts";
import { echoedText, revoked, whatsappUser } from "#/test-support/channel.ts";

// What nobody has read yet (docs/domain/assistant.md § Inbox): a patient's
// message, until anyone who reads the conversation has it on their screen.

vi.mock(import("#/organization/whatsapp-channel.ts"), () => ({
  channelFor: () => fakeChannel,
}));

const martinaPhone = "+5491155550000";
const brunoPhone = "+5491155550001";

let world: Awaited<ReturnType<typeof setUpBookingWorld>>;

let minutesIn = 0;

/** A minute after the last one, as Meta's webhook hands it over. */
async function writes(
  from: string,
  text: string,
  message: Partial<IncomingWhatsappMessage> = {},
): Promise<{ whatsappId: string; sentAt: number }> {
  minutesIn += 1;
  const sent = {
    whatsappId: `wamid.${crypto.randomUUID()}`,
    from: userWithPhone(from),
    sentAt: Date.UTC(2098, 11, 1, 12, minutesIn),
    type: "text",
    text,
    payload: "{}",
    ...message,
  };
  expectOk(
    await world.organization.storeWhatsappEvents({
      messages: [sent],
      statuses: [],
      templateStatuses: [],
      templateCategories: [],
      numberEvents: [],
    }),
  );
  return sent;
}

const listed = async (caller = world.receptionist, onlyUnread = false) =>
  expectOk(await world.organization.listConversations(caller, { onlyUnread }));

/** How many unread messages each number has, as reception's list says. */
async function unreadByPhone() {
  const { conversations } = await listed();
  const unread: Record<string, number> = {};
  for (const one of conversations) {
    unread[one.phone ?? "none"] = one.unread;
  }
  return unread;
}

const inMenu = async (caller = world.receptionist) =>
  expectOk(await world.organization.countUnreadConversations(caller)).count;

async function idOf(phone: string) {
  const { conversations } = await listed(adminCaller);
  return conversations.find((one) => one.phone === phone)!.id;
}

/** `caller` opens the conversation and has all of it on their screen. */
async function opens(phone: string, caller = world.receptionist) {
  const conversationId = await idOf(phone);
  const { unreadIds } = expectOk(
    await world.organization.readConversation(caller, { conversationId }),
  );
  return world.organization.markConversationRead(caller, { conversationId, messageIds: unreadIds });
}

beforeEach(async () => {
  minutesIn = 0;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2098-12-01T15:00:00Z"));
  fakeMeta.reset();
  world = await setUpBookingWorld();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("the unread conversations", () => {
  it("counts a patient's messages until one person has them on their screen, for everyone", async () => {
    await writes(martinaPhone, "hola");
    await writes(martinaPhone, "hay turnos?");
    await writes(brunoPhone, "buenas");

    expect(await unreadByPhone()).toEqual({ [martinaPhone]: 2, [brunoPhone]: 1 });
    expect((await listed()).counts.unread).toBe(2);
    expect(await inMenu()).toBe(2);

    expectOk(await opens(martinaPhone));

    expect(await unreadByPhone()).toEqual({ [martinaPhone]: 0, [brunoPhone]: 1 });
    expect((await listed(adminCaller, true)).conversations.map((one) => one.phone)).toEqual([
      brunoPhone,
    ]);
    expect(await inMenu(adminCaller)).toBe(1);
  });

  it("leaves unread what came after the messages on the screen", async () => {
    await writes(martinaPhone, "hola");
    const conversationId = await idOf(martinaPhone);
    const { unreadIds } = expectOk(
      await world.organization.readConversation(world.receptionist, { conversationId }),
    );
    await writes(martinaPhone, "hay turnos?");

    expectOk(
      await world.organization.markConversationRead(world.receptionist, {
        conversationId,
        messageIds: unreadIds,
      }),
    );

    expect(await unreadByPhone()).toEqual({ [martinaPhone]: 1 });
  });

  it("does not count a reaction, nor a message the patient deleted", async () => {
    const said = await writes(martinaPhone, "hola");
    expectOk(await opens(martinaPhone));
    await writes(martinaPhone, "👍", { type: reactionType, reactsTo: said.whatsappId });

    const { whatsappId } = await writes(martinaPhone, "me equivoqué");
    expect(await inMenu()).toBe(1);
    await world.organization.deliverChannelEvents([
      revoked(whatsappId, whatsappUser(martinaPhone)),
    ]);

    expect(await inMenu()).toBe(0);
  });

  it("reads what the patient had sent by a reply typed on the practice's phone, and nothing after", async () => {
    await writes(martinaPhone, "hola");
    const { sentAt } = await writes(martinaPhone, "hay turnos?");
    await writes(martinaPhone, "para el jueves");
    await world.organization.deliverChannelEvents([
      echoedText("wamid.phone", "Sí, ¿qué día?", whatsappUser(martinaPhone), sentAt + 1000),
    ]);

    expect(await unreadByPhone()).toEqual({ [martinaPhone]: 1 });
  });

  it("has as read a message that arrives after the phone's reply to it", async () => {
    // Just after the first message below, which is delivered second.
    const repliedAt = Date.UTC(2098, 11, 1, 12, 1, 30);
    await world.organization.deliverChannelEvents([
      echoedText("wamid.phone", "Sí, ¿qué día?", whatsappUser(martinaPhone), repliedAt),
    ]);

    await writes(martinaPhone, "hay turnos?");
    expect(await inMenu()).toBe(0);

    await writes(martinaPhone, "el jueves");
    expect(await unreadByPhone()).toEqual({ [martinaPhone]: 1 });
  });

  it("leaves unread a message of the same second as the phone's reply, whichever arrives first", async () => {
    const { sentAt } = await writes(martinaPhone, "hola");
    await world.organization.deliverChannelEvents([
      echoedText("wamid.phone", "¡Hola!", whatsappUser(martinaPhone), sentAt),
      echoedText("wamid.phone-2", "¡Hola!", whatsappUser(brunoPhone), sentAt + 60_000),
    ]);
    await writes(brunoPhone, "buenas");

    expect(await unreadByPhone()).toEqual({ [martinaPhone]: 1, [brunoPhone]: 1 });
  });

  it("refuses a stranger, a deactivated member and one who must change their password, marking nothing", async () => {
    await writes(martinaPhone, "hola");
    const conversationId = await idOf(martinaPhone);
    const { unreadIds: messageIds } = expectOk(
      await world.organization.readConversation(world.receptionist, { conversationId }),
    );
    const refused = [
      { caller: { userId: "user-stranger" }, reason: "unauthenticated" },
      {
        caller: await addRefusedAdmin(world.organization, "deactivated"),
        reason: "unauthenticated",
      },
      {
        caller: await addRefusedAdmin(world.organization, "mustChangePassword"),
        reason: "mustChangePassword",
      },
    ];

    for (const { caller, reason } of refused) {
      const refusal = { ok: false, reason };
      expect(await world.organization.countUnreadConversations(caller)).toEqual(refusal);
      expect(
        await world.organization.markConversationRead(caller, { conversationId, messageIds }),
      ).toEqual(refusal);
    }
    expect(await inMenu()).toBe(1);
  });

  it("counts for a practitioner only the conversations handed to them, and lets them mark no other", async () => {
    await writes(martinaPhone, "hola");
    await writes(brunoPhone, "buenas");
    const [martina, bruno] = [await idOf(martinaPhone), await idOf(brunoPhone)];
    const { unreadIds: brunoIds } = expectOk(
      await world.organization.readConversation(world.receptionist, { conversationId: bruno }),
    );
    expect(brunoIds).toHaveLength(1);
    await inStorage(world.organization, (database) => {
      const opened = database
        .insert(handoff)
        .values({ conversationId: martina, reason: "clinical", forPractitioner: true })
        .returning({ id: handoff.id })
        .get();
      database
        .insert(handoffRecipient)
        .values({ handoffId: opened.id, memberId: world.juan.caller.userId })
        .run();
    });

    expect(await inMenu(world.juan.caller)).toBe(1);
    expect((await listed(world.juan.caller)).counts).toEqual({ unread: 1, withHandoff: 1 });
    expect(
      await world.organization.markConversationRead(world.juan.caller, {
        conversationId: bruno,
        messageIds: brunoIds,
      }),
    ).toEqual({ ok: false, reason: "notFound" });

    expectOk(await opens(martinaPhone, world.juan.caller));
    expect(await unreadByPhone()).toEqual({ [martinaPhone]: 0, [brunoPhone]: 1 });
  });
});
