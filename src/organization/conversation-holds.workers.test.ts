import { runDurableObjectAlarm } from "cloudflare:test";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  addRefusedAdmin,
  adminCaller,
  afterTheWait,
  at,
  expectOk,
  fakeChannel,
  fakeMeta,
  inStorage,
  patientSends,
  patientWrites,
  scriptedModel,
  setUpBookingWorld,
} from "#/organization/organization.test-support.ts";
import { staffReplyNote } from "#/lib/assistant.ts";
import { splitPhone } from "#/lib/phones.ts";
import type { Caller } from "#/organization/members.ts";
import { handoff, whatsappMessage } from "#/organization/whatsapp-schema.ts";
import { echoedText, whatsappUser } from "#/test-support/channel.ts";

// Taking a conversation over from the inbox (docs/domain/assistant.md §
// Inbox), through the object's methods: a person holds it, the assistant
// stays silent in it and still judges, the person's reply goes under their
// name and closes the open handoff, and the conversation goes back to the
// assistant when returned or after the admin's return time. Meta is faked at
// its HTTP boundary and the model scripted at its port.

vi.mock(import("#/organization/whatsapp-channel.ts"), () => ({
  channelFor: () => fakeChannel,
}));

vi.mock(import("#/organization/assistant-model.ts"), async (original) => ({
  ...(await original()),
  assistantModelFor: () => scriptedModel,
}));

const martinaPhone = "+5491155550000";
const minute = 60_000;
const hour = 60 * minute;

let world: Awaited<ReturnType<typeof setUpBookingWorld>>;
let conversationId: string;
let appointmentId: string;

/** Martina writes `text`, which Meta stamps `sentAt`. */
function writes(text: string, sentAt = Date.now()) {
  return patientWrites(world.organization, text, martinaPhone, sentAt);
}

function turn() {
  return afterTheWait(world.organization);
}

/** Martina's conversation as `caller` reads it. */
async function read(caller: Caller = adminCaller) {
  return expectOk(await world.organization.readConversation(caller, { conversationId }));
}

async function openHandoffs(caller: Caller = adminCaller) {
  return expectOk(await world.organization.listOpenHandoffs(caller, {})).handoffs;
}

function takeOver(caller: Caller) {
  return world.organization.takeOverConversation(caller, { conversationId });
}

function reply(caller: Caller, text: string, takeOver?: boolean) {
  return world.organization.replyToConversation(caller, { conversationId, text, takeOver });
}

/** Has the next turn hand the conversation off, to the practitioner or not, about Martina's appointment. */
async function handedOff(forPractitioner: boolean) {
  await writes(
    forPractitioner ? "me duele mucho la muela, tomo algo?" : "quiero hablar con alguien",
  );
  scriptedModel.script((one) => {
    one.call("judge_messages", {
      healthQuestion: forPractitioner,
      emergency: false,
      ...(forPractitioner && { treatedBy: appointmentId }),
    });
    one.call("hand_off", {
      reason: forPractitioner ? "clinical" : "patient_asked",
      appointmentId,
    });
    return "Ya te paso con alguien.";
  });
  await turn();
  fakeMeta.requests = [];
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2098-12-01T12:00:00Z"));
  fakeMeta.reset();
  scriptedModel.reset();
  world = await setUpBookingWorld();
  await world.addSchedule({ practitionerId: world.juan.practitionerId });
  const medicalServiceId = (await world.addMedicalService(world.juan.practitionerId)).id;
  const patient = await world.addPatient("Martina", martinaPhone);
  appointmentId = (
    await world.book({
      practitionerId: world.juan.practitionerId,
      patientId: patient.id,
      medicalServiceId,
      start: at("12:00"),
      durationMinutes: 30,
    })
  ).id;
  await writes("hola");
  await turn();
  const listed = expectOk(await world.organization.listConversations(adminCaller, {}));
  conversationId = listed.conversations[0]!.id;
  fakeMeta.requests = [];
  scriptedModel.reset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("taking a conversation over", () => {
  it("makes a receptionist its holder with no handoff, and the assistant only judges while they hold it", async () => {
    const taken = expectOk(await takeOver(world.receptionist));

    expect(taken.heldUntil).toBe(Date.now() + 4 * hour);
    expect((await read()).window.open).toBe(true);
    expect((await read()).hold).toEqual({
      holder: "Rita Paz",
      fromPhone: false,
      heldUntil: Date.now() + 4 * hour,
      mine: false,
    });
    expect((await read(world.receptionist)).hold?.mine).toBe(true);

    await writes("me confirmás el horario?");
    await turn();

    expect(scriptedModel.turns).toHaveLength(1);
    expect(fakeMeta.textsSent()).toEqual([]);
    expect((await read()).messages.at(-1)).toMatchObject({ judgement: "notForPractitioner" });
  });

  it("keeps the assistant from proposing or accepting a change while a member holds it", async () => {
    await writes("cancelame el turno");
    scriptedModel.script((one) => {
      one.call("judge_messages", { healthQuestion: false, emergency: false });
      one.call("propose_change", { appointmentId, kind: "cancel" });
      return "¿Te lo cancelo?";
    });
    await turn();
    expectOk(await takeOver(world.receptionist));

    await writes("sí");
    scriptedModel.script((one) => {
      one.call("judge_messages", { healthQuestion: false, emergency: false });
      one.call("propose_change", { appointmentId, kind: "confirm" });
      one.call("accept_proposal");
      return "Listo.";
    });
    await turn();

    expect(scriptedModel.calls.slice(-2).map((call) => call.result)).toEqual([
      { ok: false, reason: "held" },
      { ok: false, reason: "held" },
    ]);
    expect((await world.appointmentOf(appointmentId)).status).toBe("booked");
  });

  it("is refused to a practitioner it was not handed to, though they have the patient's appointment", async () => {
    expect(await takeOver(world.juan.caller)).toEqual({ ok: false, reason: "notFound" });
    await handedOff(true);
    expect(await takeOver(world.lucia.caller)).toEqual({ ok: false, reason: "notFound" });
    expectOk(await takeOver(world.juan.caller));
  });

  it("takes it from whoever held it", async () => {
    await handedOff(true);
    expectOk(await takeOver(world.receptionist));
    expectOk(await takeOver(world.juan.caller));

    expect((await read()).hold?.holder).toBe("Juan Gómez");
  });
});

describe("a reply that takes the conversation over", () => {
  it("makes its writer the holder when the assistant held it", async () => {
    expectOk(await reply(world.receptionist, "Hola, te escribe Rita."));

    expect((await read(world.receptionist)).hold).toMatchObject({ holder: "Rita Paz", mine: true });
  });

  it("is refused while another member holds it, unless its writer agreed to take it from them, sending nothing", async () => {
    await handedOff(true);
    expectOk(await takeOver(world.juan.caller));

    expect(await reply(world.receptionist, "Hola")).toEqual({ ok: false, reason: "heldByOther" });
    expect(fakeMeta.textsSent()).toEqual([]);
    expect((await read()).hold?.holder).toBe("Juan Gómez");

    expectOk(await reply(world.receptionist, "Hola", true));

    expect(fakeMeta.textsSent()).toEqual([{ to: "5491155550000", text: "Hola" }]);
    expect((await read(world.receptionist)).hold).toMatchObject({ holder: "Rita Paz", mine: true });
  });

  it("is refused while another reply to the conversation is still sending, sending nothing more", async () => {
    const releaseSend = fakeMeta.holdNext();
    const replying = reply(world.receptionist, "Hola");
    await fakeMeta.received(world.organization, 1);
    const second = await reply(adminCaller, "Buen día", true);
    releaseSend();

    expectOk(await replying);
    expect(second).toEqual({ ok: false, reason: "replySending" });
    expect(fakeMeta.textsSent()).toEqual([{ to: "5491155550000", text: "Hola" }]);
  });

  it("that Meta refuses gives the conversation back to whoever held it", async () => {
    await handedOff(true);
    expectOk(await takeOver(world.juan.caller));
    const before = (await read()).hold;
    fakeMeta.answerNextWith(400, { error: { code: 131_000, message: "Something went wrong" } });

    expect(await reply(world.receptionist, "Hola", true)).toEqual({
      ok: false,
      reason: "sendFailed",
    });
    expect((await read()).hold).toEqual(before);
    expect((await read()).messages.map((message) => message.text)).not.toContain("Hola");
  });

  it("that Meta refuses leaves the conversation with the assistant when nobody held it", async () => {
    fakeMeta.answerNextWith(400, { error: { code: 131_000, message: "Something went wrong" } });

    expect(await reply(world.receptionist, "Hola")).toEqual({ ok: false, reason: "sendFailed" });
    expect((await read()).hold).toBeNull();
    expect((await read()).messages.map((message) => message.text)).not.toContain("Hola");
  });
});

describe("who may hold, reply, return and set the return time", () => {
  /** Each of the methods, called by `caller`. */
  function everyMethod(caller: Caller) {
    return Promise.all([
      takeOver(caller),
      reply(caller, "Hola"),
      world.organization.returnConversation(caller, { conversationId }),
      world.organization.saveReturnTime(caller, { hours: 2 }),
    ]);
  }

  it("refuses an unknown member, a deactivated one, and one who must still change their password", async () => {
    const deactivated = await addRefusedAdmin(world.organization, "deactivated");
    const mustChange = await addRefusedAdmin(world.organization, "mustChangePassword");
    const refusals = [
      [{ userId: "user-nobody" }, "unauthenticated"],
      [deactivated, "unauthenticated"],
      [mustChange, "mustChangePassword"],
    ] as const;

    for (const [caller, reason] of refusals) {
      expect(await everyMethod(caller)).toEqual(Array(4).fill({ ok: false, reason }));
    }
    expect((await read()).hold).toBeNull();
    expect(fakeMeta.textsSent()).toEqual([]);
  });
});

describe("a person's reply", () => {
  it("goes to the patient as written, without its writer's name, inside the window, and closes the open handoff", async () => {
    await handedOff(false);
    expectOk(await takeOver(world.receptionist));

    expectOk(await reply(world.receptionist, "  Hola Martina, te llamo en un rato.  "));

    expect(fakeMeta.textsSent()).toEqual([
      { to: "5491155550000", text: "Hola Martina, te llamo en un rato." },
    ]);
    expect((await read()).messages.at(-1)).toMatchObject({
      direction: "outgoing",
      text: "Hola Martina, te llamo en un rato.",
      sentBy: "Rita Paz",
    });
    expect(await openHandoffs()).toEqual([]);
  });

  it("keeps the hold for the return time from the reply on", async () => {
    expectOk(await takeOver(world.receptionist));
    vi.setSystemTime(Date.now() + hour);

    expectOk(await reply(world.receptionist, "Ya lo reviso."));

    expect((await read()).hold?.heldUntil).toBe(Date.now() + 4 * hour);
  });

  it("from a receptionist leaves a handoff to the practitioner open, which the practitioner's reply closes, read by reception too", async () => {
    await handedOff(true);
    expectOk(await takeOver(world.receptionist));
    expectOk(await reply(world.receptionist, "Te pasamos con el profesional."));

    expect((await openHandoffs()).map((one) => one.forPractitioner)).toEqual([true]);

    expectOk(await takeOver(world.juan.caller));
    expectOk(await reply(world.juan.caller, "Tomá un analgésico y venite mañana."));

    expect(await openHandoffs()).toEqual([]);
    expect((await read(world.receptionist)).messages.at(-1)).toMatchObject({
      direction: "outgoing",
      text: "Tomá un analgésico y venite mañana.",
      sentBy: "Juan Gómez",
    });
  });

  it("that Meta reports failed reopens the handoff it closed, and tells its writer", async () => {
    await handedOff(false);
    expectOk(await takeOver(world.receptionist));
    expectOk(await reply(world.receptionist, "Hola Martina, te llamo en un rato."));
    expect(await openHandoffs()).toEqual([]);
    const [sent] = await inStorage(world.organization, (database) =>
      database
        .select({ whatsappId: whatsappMessage.whatsappId })
        .from(whatsappMessage)
        .where(eq(whatsappMessage.text, "Hola Martina, te llamo en un rato."))
        .all(),
    );

    expectOk(
      await world.organization.storeWhatsappEvents({
        messages: [],
        statuses: [{ whatsappId: sent!.whatsappId, status: "failed", at: Date.now() }],
        templateStatuses: [],
        templateCategories: [],
        numberEvents: [],
      }),
    );

    expect(await openHandoffs()).toMatchObject([{ reason: "patientAsked" }]);
    expect((await read()).messages.at(-1)).toMatchObject({ sentBy: "Rita Paz", status: "failed" });
    const told = expectOk(await world.organization.listNotifications(world.receptionist));
    expect(told.notifications.filter((one) => one.kind === "replyFailed")).toMatchObject([
      { conversationId, patient: { name: "Martina Paz" } },
    ]);
  });

  it("that Meta reports failed names no patient in its notice when the number stands for several", async () => {
    await handedOff(false);
    // A sibling on the same number, first by name.
    expectOk(
      await world.organization.registerPatient(adminCaller, {
        firstName: "Ana",
        lastName: "Paz",
        phone: splitPhone(martinaPhone),
        confirmDuplicates: true,
        editorId: world.juan.caller.userId,
      }),
    );
    expectOk(await takeOver(world.receptionist));
    expectOk(await reply(world.receptionist, "Hola, te llamo en un rato."));
    const [sent] = await inStorage(world.organization, (database) =>
      database
        .select({ whatsappId: whatsappMessage.whatsappId })
        .from(whatsappMessage)
        .where(eq(whatsappMessage.text, "Hola, te llamo en un rato."))
        .all(),
    );

    expectOk(
      await world.organization.storeWhatsappEvents({
        messages: [],
        statuses: [{ whatsappId: sent!.whatsappId, status: "failed", at: Date.now() }],
        templateStatuses: [],
        templateCategories: [],
        numberEvents: [],
      }),
    );

    const told = expectOk(await world.organization.listNotifications(world.receptionist));
    expect(told.notifications.filter((one) => one.kind === "replyFailed")).toMatchObject([
      { conversationId, patient: null },
    ]);
  });

  it("reopens the handoff it closed when Meta reports more replies failed in one call than one statement binds", async () => {
    await handedOff(false);
    expectOk(await takeOver(world.receptionist));
    for (let written = 0; written < 110; written++) {
      expectOk(await reply(world.receptionist, `Respuesta ${written}`));
    }
    expect(await openHandoffs()).toEqual([]);
    const sent = await inStorage(world.organization, (database) =>
      database
        .select({ whatsappId: whatsappMessage.whatsappId })
        .from(whatsappMessage)
        .where(eq(whatsappMessage.direction, "outgoing"))
        .all(),
    );

    expectOk(
      await world.organization.storeWhatsappEvents({
        messages: [],
        statuses: sent.map((one) => ({
          whatsappId: one.whatsappId,
          status: "failed" as const,
          at: Date.now(),
        })),
        templateStatuses: [],
        templateCategories: [],
        numberEvents: [],
      }),
    );

    expect(await openHandoffs()).toMatchObject([{ reason: "patientAsked" }]);
  });

  it("that Meta reports failed reopens nothing beside a handoff of its kind opened since", async () => {
    await handedOff(false);
    expectOk(await takeOver(world.receptionist));
    expectOk(await reply(world.receptionist, "Hola Martina, te llamo en un rato."));
    await handedOff(false);
    const [sent] = await inStorage(world.organization, (database) =>
      database
        .select({ whatsappId: whatsappMessage.whatsappId })
        .from(whatsappMessage)
        .where(eq(whatsappMessage.text, "Hola Martina, te llamo en un rato."))
        .all(),
    );

    expectOk(
      await world.organization.storeWhatsappEvents({
        messages: [],
        statuses: [{ whatsappId: sent!.whatsappId, status: "failed", at: Date.now() }],
        templateStatuses: [],
        templateCategories: [],
        numberEvents: [],
      }),
    );

    expect(await openHandoffs()).toHaveLength(1);
    const told = expectOk(await world.organization.listNotifications(world.receptionist));
    expect(told.notifications.filter((one) => one.kind === "replyFailed")).toHaveLength(1);
  });

  it("that fail together with the same time reopen the newer handoff, the one a later reply answered", async () => {
    const sentWhatsappId = (text: string) =>
      inStorage(world.organization, (database) =>
        database
          .select({ whatsappId: whatsappMessage.whatsappId })
          .from(whatsappMessage)
          .where(eq(whatsappMessage.text, text))
          .get(),
      );
    await handedOff(false);
    expectOk(await takeOver(world.receptionist));
    const repliedAt = Date.now();
    expectOk(await reply(world.receptionist, "Primera respuesta."));
    // Given back, so the next handoff to reception opens rather than waiting on the hold,
    // asked after the first reply, which would answer it otherwise.
    expectOk(await world.organization.returnConversation(world.receptionist, { conversationId }));
    vi.setSystemTime(repliedAt + 60_000);
    await handedOff(false);
    const [newer] = await openHandoffs();
    expectOk(await takeOver(world.receptionist));
    // Both replies carry the same time.
    vi.setSystemTime(repliedAt);
    expectOk(await reply(world.receptionist, "Segunda respuesta."));
    const first = await sentWhatsappId("Primera respuesta.");
    const second = await sentWhatsappId("Segunda respuesta.");

    expectOk(
      await world.organization.storeWhatsappEvents({
        messages: [],
        statuses: [first!, second!].map(({ whatsappId }) => ({
          whatsappId,
          status: "failed" as const,
          at: Date.now(),
        })),
        templateStatuses: [],
        templateCategories: [],
        numberEvents: [],
      }),
    );

    expect((await openHandoffs()).map((one) => one.id)).toEqual([newer!.id]);
  });

  it("as long as Meta takes goes whole, with nothing added to it", async () => {
    expectOk(await takeOver(world.receptionist));
    const longest = "a".repeat(4096);

    expectOk(await reply(world.receptionist, longest));

    expect(fakeMeta.textsSent()).toEqual([{ to: "5491155550000", text: longest }]);
  });

  it("is refused when Meta refuses it, leaving the handoff open", async () => {
    await handedOff(false);
    expectOk(await takeOver(world.receptionist));
    fakeMeta.answerNextWith(400, { error: { code: 131_000, message: "Something went wrong" } });

    expect(await reply(world.receptionist, "Hola")).toEqual({ ok: false, reason: "sendFailed" });
    expect(await openHandoffs()).toHaveLength(1);
  });

  it("tells the member it may have gone when Meta's answer to it was lost, storing nothing and keeping the conversation they took with it", async () => {
    fakeMeta.loseNextTextAnswer();

    expect(await reply(world.receptionist, "Hola")).toEqual({
      ok: false,
      reason: "sendUnconfirmed",
    });
    expect(fakeMeta.textsSent()).toHaveLength(1);
    expect((await read()).messages.map((message) => message.text)).not.toContain("Hola");
    expect((await read(world.receptionist)).hold?.mine).toBe(true);
  });

  it("keeps a status Meta reports while the reply's send is still on its way", async () => {
    expectOk(await takeOver(world.receptionist));
    fakeMeta.answerNextWith(200, {
      messaging_product: "whatsapp",
      contacts: [{ input: "5491155550000", wa_id: "5491155550000" }],
      messages: [{ id: "wamid.person-reply" }],
    });
    const release = fakeMeta.holdNext();
    const replied = reply(world.receptionist, "Hola");
    await fakeMeta.received(world.organization, 1);

    expectOk(
      await world.organization.storeWhatsappEvents({
        messages: [],
        statuses: [{ whatsappId: "wamid.person-reply", status: "delivered", at: Date.now() }],
        templateStatuses: [],
        templateCategories: [],
        numberEvents: [],
      }),
    );
    release();
    expectOk(await replied);

    expect((await read()).messages.at(-1)).toMatchObject({
      text: "Hola",
      status: "delivered",
    });
  });

  it("holds the number when Meta refuses it for the number's rate limit, warning the admins, and sends nothing more while it lasts", async () => {
    expectOk(await takeOver(world.receptionist));
    fakeMeta.answerNextWith(400, { error: { code: 131048, message: "Spam rate limit hit" } });

    expect(await reply(world.receptionist, "Hola")).toEqual({ ok: false, reason: "sendFailed" });
    expect(await reply(world.receptionist, "Hola otra vez")).toEqual({
      ok: false,
      reason: "numberHeld",
    });

    expect(fakeMeta.textsSent()).toHaveLength(1);
    const notifications = expectOk(await world.organization.listNotifications(adminCaller));
    expect(notifications.notifications).toEqual([
      expect.objectContaining({ kind: "numberRateLimited" }),
    ]);
  });

  it("refuses an empty reply", async () => {
    expectOk(await takeOver(world.receptionist));
    expect(await reply(world.receptionist, "   ")).toEqual({ ok: false, reason: "invalidInput" });
  });
});

describe("giving the conversation back", () => {
  it("returns it to the assistant without a word, which answers the patient's next message", async () => {
    expectOk(await takeOver(world.receptionist));
    expectOk(await reply(world.receptionist, "Listo, ya está."));
    fakeMeta.requests = [];

    expectOk(await world.organization.returnConversation(world.receptionist, { conversationId }));

    expect((await read()).hold).toBeNull();
    expect(fakeMeta.textsSent()).toEqual([]);
    await writes("gracias");
    await turn();
    expect(fakeMeta.textsSent()).toHaveLength(1);
  });

  it("tells the model which earlier message a person at the practice wrote (#393)", async () => {
    expectOk(await takeOver(world.receptionist));
    expectOk(await reply(world.receptionist, "Listo, ya está."));
    expectOk(await world.organization.returnConversation(world.receptionist, { conversationId }));

    await writes("gracias");
    await turn();

    expect(scriptedModel.turns.at(-1)!.messages).toContainEqual({
      role: "assistant",
      content: `Hola, en qué te puedo ayudar?\n${staffReplyNote}\nListo, ya está.`,
    });
  });

  it("is refused to a member who does not hold it", async () => {
    expectOk(await takeOver(world.receptionist));

    expect(await world.organization.returnConversation(adminCaller, { conversationId })).toEqual({
      ok: false,
      reason: "notHolding",
    });
  });

  it("leaves an open handoff open", async () => {
    await handedOff(true);
    expectOk(await takeOver(world.receptionist));
    expectOk(await reply(world.receptionist, "Te pasamos con el profesional."));
    fakeMeta.requests = [];

    expectOk(await world.organization.returnConversation(world.receptionist, { conversationId }));

    expect((await openHandoffs()).map((one) => one.forPractitioner)).toEqual([true]);
    expect(fakeMeta.textsSent()).toEqual([]);
  });

  it("happens after the admin's return time, without a word", async () => {
    expectOk(await world.organization.saveReturnTime(adminCaller, { hours: 2 }));
    expectOk(await takeOver(world.receptionist));
    expectOk(await reply(world.receptionist, "Ya te confirmo."));
    fakeMeta.requests = [];

    vi.setSystemTime(Date.now() + 2 * hour - 1);
    await runDurableObjectAlarm(world.organization);
    expect((await read()).hold).not.toBeNull();

    vi.setSystemTime(Date.now() + 1);
    await runDurableObjectAlarm(world.organization);

    expect((await read()).hold).toBeNull();
    expect(fakeMeta.textsSent()).toEqual([]);
  });
});

describe("a handoff to reception while a member holds the conversation (#597)", () => {
  /** The patient asks for a person while the receptionist holds the conversation, at Meta's `sentAt`. */
  async function asks(text = "quiero hablar con alguien", sentAt = Date.now()) {
    await writes(text, sentAt);
    scriptedModel.script((one) => {
      one.call("judge_messages", { healthQuestion: false, emergency: false });
      one.call("hand_off", { reason: "patient_asked" });
      return "Ya te paso con alguien.";
    });
    await turn();
  }

  function giveBack() {
    return world.organization.returnConversation(world.receptionist, { conversationId });
  }

  /** Meta reports the reply whose text is `text` failed. */
  async function failed(text: string) {
    const sent = await inStorage(world.organization, (database) =>
      database
        .select({ whatsappId: whatsappMessage.whatsappId })
        .from(whatsappMessage)
        .where(eq(whatsappMessage.text, text))
        .get(),
    );
    expectOk(
      await world.organization.storeWhatsappEvents({
        messages: [],
        statuses: [{ whatsappId: sent!.whatsappId, status: "failed" as const, at: Date.now() }],
        templateStatuses: [],
        templateCategories: [],
        numberEvents: [],
      }),
    );
  }

  const asked = [{ reason: "patientAsked", forPractitioner: false }];

  beforeEach(async () => {
    expectOk(await takeOver(world.receptionist));
  });

  it("does not open while they hold it, and the patient is told nothing", async () => {
    await asks();

    expect(await openHandoffs()).toEqual([]);
    expect(fakeMeta.textsSent()).toEqual([]);
  });

  it("opens when they give the conversation back without answering it, telling the patient nothing", async () => {
    await asks();
    expect(await openHandoffs()).toEqual([]);

    expectOk(await giveBack());

    expect(await openHandoffs()).toMatchObject(asked);
    expect(fakeMeta.textsSent()).toEqual([]);
  });

  it("opens when the hold runs out unanswered", async () => {
    await asks();
    expect(await openHandoffs()).toEqual([]);

    vi.setSystemTime(Date.now() + 4 * hour);
    await runDurableObjectAlarm(world.organization);

    expect((await read()).hold).toBeNull();
    expect(await openHandoffs()).toMatchObject(asked);
  });

  it("is answered by their reply after it, so giving the conversation back opens nothing", async () => {
    await asks();
    expectOk(await reply(world.receptionist, "Hola, te escucho."));

    expectOk(await giveBack());

    expect(await openHandoffs()).toEqual([]);
  });

  it("is answered by a reply that reached Meta while the model was still reading it", async () => {
    await writes("quiero hablar con alguien");
    expectOk(await reply(world.receptionist, "Hola, te escucho."));
    scriptedModel.script((one) => {
      one.call("judge_messages", { healthQuestion: false, emergency: false });
      one.call("hand_off", { reason: "patient_asked" });
      return "";
    });
    await turn();

    expectOk(await giveBack());

    expect(await openHandoffs()).toEqual([]);
  });

  it("is answered by their reply though they gave the conversation back before the model read it", async () => {
    await writes("quiero hablar con alguien");
    expectOk(await reply(world.receptionist, "Hola, te escucho."));
    expectOk(await giveBack());
    scriptedModel.script((one) => {
      one.call("judge_messages", { healthQuestion: false, emergency: false });
      one.call("hand_off", { reason: "patient_asked" });
      return "Ya te paso con alguien.";
    });
    await turn();

    expect(await openHandoffs()).toEqual([]);
    expect(fakeMeta.textsSent().map((sent) => sent.text)).toEqual(["Hola, te escucho."]);
  });

  it("is not answered by a reply still sending when it arrived, though Meta stamps it in that second", async () => {
    const sendBegan = Date.now();
    const releaseSend = fakeMeta.holdNext();
    const replying = reply(world.receptionist, "Hola, ¿en qué te ayudo?");
    await fakeMeta.received(world.organization, 1);
    vi.setSystemTime(sendBegan + 600);
    await writes("quiero hablar con alguien", sendBegan);
    releaseSend();
    expectOk(await replying);
    scriptedModel.script((one) => {
      one.call("judge_messages", { healthQuestion: false, emergency: false });
      one.call("hand_off", { reason: "patient_asked" });
      return "";
    });
    await turn();

    expectOk(await giveBack());

    expect(await openHandoffs()).toMatchObject(asked);
  });

  it("keeps waiting on the newer request when Meta delivers an older one late", async () => {
    const start = Date.now();
    vi.setSystemTime(start + 2 * minute);
    await asks("quiero hablar con alguien");
    vi.setSystemTime(start + 3 * minute);
    await asks("hola", start);
    // Typed on the phone after the late message, before the newer one: it answers only the late one.
    vi.setSystemTime(start + 4 * minute);
    await world.organization.deliverChannelEvents([
      echoedText("wamid.del-telefono", "Hola.", whatsappUser(martinaPhone), start + minute),
    ]);

    vi.setSystemTime(start + minute + 4 * hour);
    await runDurableObjectAlarm(world.organization);

    expect((await read()).hold).toBeNull();
    expect(await openHandoffs()).toMatchObject(asked);
  });

  it("names every kind of media the patient sent while it waited", async () => {
    await patientSends(world.organization, "image", martinaPhone);
    await turn();
    await patientSends(world.organization, "document", martinaPhone);
    await turn();

    expectOk(await giveBack());

    expect(await openHandoffs()).toMatchObject([
      { reason: "media", forPractitioner: false, media: ["image", "document"] },
    ]);
  });

  it("says what the first request was about, as an open handoff would, with what the patient sent since", async () => {
    await patientSends(world.organization, "image", martinaPhone);
    await turn();
    await asks();

    expectOk(await giveBack());

    expect(await openHandoffs()).toMatchObject([
      { reason: "media", forPractitioner: false, media: ["image"] },
    ]);
  });

  it("is covered at the hold's end by a handoff to the practitioner, for a health question theirs is not", async () => {
    await writes("me duele una muela, tomo algo?");
    scriptedModel.script((one) => {
      one.call("judge_messages", { healthQuestion: true, emergency: false });
      one.call("hand_off", { reason: "clinical" });
      return "";
    });
    await turn();
    await handedOff(true);

    expectOk(await giveBack());

    expect(await openHandoffs()).toMatchObject([{ reason: "clinical", forPractitioner: true }]);
  });

  it("says what the first request was about though Meta delivers a later one out of order", async () => {
    await patientSends(world.organization, "image", martinaPhone);
    await turn();
    const askedAt = Date.now() + minute;
    vi.setSystemTime(askedAt + minute);
    await asks("quiero hablar con alguien");
    vi.setSystemTime(askedAt + 2 * minute);
    await asks("hola?", askedAt);

    expectOk(await giveBack());

    expect(await openHandoffs()).toMatchObject([
      { reason: "media", forPractitioner: false, media: ["image"] },
    ]);
  });

  it("is not answered by a reply written before it", async () => {
    expectOk(await reply(world.receptionist, "Hola, ¿en qué te ayudo?"));
    vi.setSystemTime(Date.now() + 60_000);
    await asks();

    expectOk(await giveBack());

    expect(await openHandoffs()).toMatchObject(asked);
  });

  it("opens for the newest request when a reply came between two", async () => {
    await asks();
    vi.setSystemTime(Date.now() + 60_000);
    expectOk(await reply(world.receptionist, "Ya te atiendo."));
    vi.setSystemTime(Date.now() + 60_000);
    await asks("sigo esperando, quiero hablar con alguien");

    expectOk(await giveBack());

    expect(await openHandoffs()).toMatchObject(asked);
  });

  it("opens when the reply that answered it failed before the hold ended", async () => {
    await asks();
    expectOk(await reply(world.receptionist, "Hola, te escucho."));
    await failed("Hola, te escucho.");

    expectOk(await giveBack());

    expect(await openHandoffs()).toMatchObject(asked);
  });

  it("opens when the reply that answered it fails after the hold ended", async () => {
    await asks();
    expectOk(await reply(world.receptionist, "Hola, te escucho."));
    expectOk(await giveBack());
    expect(await openHandoffs()).toEqual([]);

    await failed("Hola, te escucho.");

    const [opened] = await openHandoffs();
    expect(opened).toMatchObject(asked[0]!);
    // Reception was never told of it: it is now, and its countdown runs.
    const told = expectOk(await world.organization.listNotifications(adminCaller));
    expect(
      told.notifications.filter((one) => one.kind === "handoff").map((one) => one.handoff),
    ).toMatchObject([{ conversationId, reason: "patientAsked" }]);
    const stored = await inStorage(world.organization, (database) =>
      database
        .select({ countsDown: handoff.countsDown })
        .from(handoff)
        .where(eq(handoff.id, opened!.id))
        .get(),
    );
    expect(stored?.countsDown).toBe(true);
  });

  it("opens when the reply that answered it fails, though one sent as it arrived came in that second", async () => {
    const sendBegan = Date.now();
    const releaseSend = fakeMeta.holdNext();
    const replying = reply(world.receptionist, "Un momento.");
    await fakeMeta.received(world.organization, 1);
    vi.setSystemTime(sendBegan + 600);
    await asks("quiero hablar con alguien", sendBegan);
    releaseSend();
    expectOk(await replying);
    expectOk(await reply(world.receptionist, "Hola, te escucho."));
    expectOk(await giveBack());
    expect(await openHandoffs()).toEqual([]);

    await failed("Hola, te escucho.");

    expect(await openHandoffs()).toMatchObject(asked);
  });

  it("opens again when a second reply that closed it fails, though one sent as it arrived came in that second", async () => {
    const sendBegan = Date.now();
    const releaseSend = fakeMeta.holdNext();
    const replying = reply(world.receptionist, "Un momento.");
    await fakeMeta.received(world.organization, 1);
    vi.setSystemTime(sendBegan + 600);
    await asks("quiero hablar con alguien", sendBegan);
    releaseSend();
    expectOk(await replying);
    expectOk(await reply(world.receptionist, "Hola, te escucho."));
    expectOk(await giveBack());
    await failed("Hola, te escucho.");
    expectOk(await takeOver(world.receptionist));
    expectOk(await reply(world.receptionist, "Perdón, ¿me escuchás?"));
    expectOk(await giveBack());
    expect(await openHandoffs()).toEqual([]);

    await failed("Perdón, ¿me escuchás?");

    expect(await openHandoffs()).toMatchObject(asked);
  });

  it("stays closed when the reply that answered it fails beside a handoff to the practitioner, for a health question theirs is not", async () => {
    await writes("me duele una muela, tomo algo?");
    scriptedModel.script((one) => {
      one.call("judge_messages", { healthQuestion: true, emergency: false });
      one.call("hand_off", { reason: "clinical" });
      return "";
    });
    await turn();
    expectOk(await reply(world.receptionist, "Hola, te escucho."));
    expectOk(await giveBack());
    await handedOff(true);

    await failed("Hola, te escucho.");

    expect(await openHandoffs()).toMatchObject([{ reason: "clinical", forPractitioner: true }]);
  });

  it("leaves nothing to reopen once a handoff to the practitioner covered it and they closed theirs", async () => {
    await writes("me duele una muela, tomo algo?");
    scriptedModel.script((one) => {
      one.call("judge_messages", { healthQuestion: true, emergency: false });
      one.call("hand_off", { reason: "clinical" });
      return "";
    });
    await turn();
    expectOk(await reply(world.receptionist, "Hola, te escucho."));
    expectOk(await giveBack());
    await handedOff(true);
    await failed("Hola, te escucho.");
    const [theirs] = await openHandoffs();
    expectOk(await world.organization.resolveHandoff(world.juan.caller, { handoffId: theirs!.id }));
    expectOk(await takeOver(world.receptionist));
    expectOk(await reply(world.receptionist, "¿Algo más?"));
    expectOk(await giveBack());

    await failed("¿Algo más?");

    expect(await openHandoffs()).toEqual([]);
  });

  it("hands the photo a covered health question took in to reception at the hold's end", async () => {
    await writes("me duele una muela, tomo algo?");
    scriptedModel.script((one) => {
      one.call("judge_messages", { healthQuestion: true, emergency: false });
      one.call("hand_off", { reason: "clinical" });
      return "";
    });
    await turn();
    await patientSends(world.organization, "image", martinaPhone);
    await turn();
    await handedOff(true);

    expectOk(await giveBack());

    const open = await openHandoffs();
    expect(open).toHaveLength(2);
    expect(open).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ reason: "clinical", forPractitioner: true }),
        expect.objectContaining({ reason: "media", forPractitioner: false, media: ["image"] }),
      ]),
    );
  });

  it("says what the first request was about when it waits again on a new hold", async () => {
    await patientSends(world.organization, "image", martinaPhone);
    await turn();
    const between = Date.now() + minute;
    vi.setSystemTime(between + minute);
    await asks("quiero hablar con alguien");
    expectOk(await reply(world.receptionist, "Hola, te escucho."));
    expectOk(await giveBack());
    expectOk(await takeOver(world.receptionist));
    vi.setSystemTime(between + 2 * minute);
    await asks("hola?", between);
    await failed("Hola, te escucho.");

    expectOk(await giveBack());

    expect(await openHandoffs()).toMatchObject([
      { reason: "media", forPractitioner: false, media: ["image"] },
    ]);
  });

  it("goes to whoever reception is when the reply that answered it fails", async () => {
    await asks();
    expectOk(await reply(world.receptionist, "Hola, te escucho."));
    expectOk(await giveBack());
    expectOk(
      await world.organization.saveHandoffContacts(adminCaller, {
        memberIds: [world.receptionist.userId, world.juan.caller.userId],
      }),
    );

    await failed("Hola, te escucho.");

    const [opened] = await openHandoffs();
    expect(opened).toMatchObject(asked[0]!);
    expect([...opened!.recipients].sort()).toEqual(["Juan Gómez", "Rita Paz"]);
  });

  it("waits on a new hold when the reply that answered it fails during it, and opens when that one ends", async () => {
    await asks();
    expectOk(await reply(world.receptionist, "Hola, te escucho."));
    expectOk(await giveBack());
    expectOk(await takeOver(world.receptionist));

    await failed("Hola, te escucho.");

    expect(await openHandoffs()).toEqual([]);
    const told = expectOk(await world.organization.listNotifications(adminCaller));
    expect(told.notifications.filter((one) => one.kind === "handoff")).toEqual([]);
    expectOk(await giveBack());
    expect(await openHandoffs()).toMatchObject(asked);
  });

  it("leaves a handoff to the practitioner opening at once while they hold it", async () => {
    await handedOff(true);

    expect(await openHandoffs()).toMatchObject([{ reason: "clinical", forPractitioner: true }]);
  });
});

describe("an emergency while a member holds the conversation", () => {
  it("gets the emergency reply anyway, and the holder an urgent notification", async () => {
    expectOk(await takeOver(world.receptionist));
    await writes("me caí y me sangra mucho la boca, no para");
    scriptedModel.script((one) => {
      one.call("judge_messages", { healthQuestion: true, emergency: true });
      return "";
    });

    await turn();

    expect(fakeMeta.textsSent().map((sent) => sent.text)).toEqual([expect.stringContaining("107")]);
    const told = expectOk(await world.organization.listNotifications(world.receptionist));
    // Named by the first patient its number stands for.
    expect(told.notifications.filter((one) => one.kind === "emergency")).toMatchObject([
      { conversationId, patient: { name: "Martina Paz", phone: martinaPhone } },
    ]);
    expect((await read()).hold).not.toBeNull();
  });

  it("names no patient when the number stands for several, since it cannot tell whose", async () => {
    // A sibling on the same number, first by name.
    expectOk(
      await world.organization.registerPatient(adminCaller, {
        firstName: "Ana",
        lastName: "Paz",
        phone: splitPhone(martinaPhone),
        confirmDuplicates: true,
        editorId: world.juan.caller.userId,
      }),
    );
    expectOk(await takeOver(world.receptionist));
    await writes("me caí y me sangra mucho la boca, no para");
    scriptedModel.script((one) => {
      one.call("judge_messages", { healthQuestion: true, emergency: true });
      return "";
    });

    await turn();

    const told = expectOk(await world.organization.listNotifications(world.receptionist));
    expect(told.notifications.filter((one) => one.kind === "emergency")).toMatchObject([
      { conversationId, patient: null },
    ]);
  });
});

describe("the return time", () => {
  it("is 4 hours until an admin sets it, and only an admin sets it", async () => {
    expect(expectOk(await world.organization.whatsappSettings(adminCaller)).returnAfterHours).toBe(
      4,
    );
    expect(await world.organization.saveReturnTime(world.receptionist, { hours: 2 })).toEqual({
      ok: false,
      reason: "forbidden",
    });

    expectOk(await world.organization.saveReturnTime(adminCaller, { hours: 8 }));

    expect(expectOk(await world.organization.whatsappSettings(adminCaller)).returnAfterHours).toBe(
      8,
    );
  });

  it("is a whole number of hours from 1 to 24", async () => {
    for (const hours of [0, 25, 1.5]) {
      expect(await world.organization.saveReturnTime(adminCaller, { hours })).toEqual({
        ok: false,
        reason: "invalidInput",
      });
    }
  });
});
