import { runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  adminCaller,
  afterTheWait,
  at,
  expectOk,
  fakeChannel,
  fakeMeta,
  inStorage,
  patientReacts,
  patientWrites,
  scriptedModel,
  setUpBookingWorld,
} from "#/organization/organization.test-support.ts";
import type { Caller } from "#/organization/members.ts";
import { handoff } from "#/organization/whatsapp-schema.ts";
import { echoedText, revoked, whatsappUser } from "#/test-support/channel.ts";

// A reply typed on the practice's phone, in the WhatsApp Business app beside
// mirana (ADR-0020 § A reply typed on the phone): it reaches mirana as an
// echo, shows in the conversation, and holds the conversation for the phone
// as a takeover in the inbox does. Meta is faked at its HTTP boundary and the
// model scripted at its port.

vi.mock(import("#/organization/whatsapp-channel.ts"), () => ({
  channelFor: () => fakeChannel,
}));

vi.mock(import("#/organization/assistant-model.ts"), async (original) => ({
  ...(await original()),
  assistantModelFor: () => scriptedModel,
}));

const martinaPhone = "+5491155550000";
const hour = 60 * 60_000;

let world: Awaited<ReturnType<typeof setUpBookingWorld>>;
let conversationId: string;
let appointmentId: string;

function writes(text: string) {
  return patientWrites(world.organization, text, martinaPhone);
}

function turn() {
  return afterTheWait(world.organization);
}

/** Staff type `text` to `phone` on the practice's phone, at Meta's `sentAt`. */
function typedOnThePhone(text: string, sentAt = Date.now(), phone = martinaPhone) {
  return world.organization.deliverChannelEvents([
    echoedText(`wamid.${crypto.randomUUID()}`, text, whatsappUser(phone), sentAt),
  ]);
}

/** Meta's report that the message `whatsappId` to Martina failed. */
function failed(whatsappId: string) {
  return {
    kind: "status" as const,
    whatsappId,
    status: "failed",
    at: Date.now(),
    recipient: whatsappUser(martinaPhone),
    errors: [{ code: 131026, title: "Message undeliverable" }],
  };
}

/** The receptionist's reply from the inbox, which Meta accepts as `whatsappId`. */
async function repliedFromTheInbox(whatsappId: string, text: string) {
  fakeMeta.answerNextWith(200, {
    messaging_product: "whatsapp",
    contacts: [{ input: "5491155550000", wa_id: "5491155550000" }],
    messages: [{ id: whatsappId }],
  });
  expectOk(
    await world.organization.replyToConversation(world.receptionist, { conversationId, text }),
  );
}

/** Martina's conversation as `caller` reads it. */
async function read(caller: Caller = adminCaller) {
  return expectOk(await world.organization.readConversation(caller, { conversationId }));
}

async function openHandoffs() {
  return expectOk(await world.organization.listOpenHandoffs(adminCaller, {})).handoffs;
}

/** Has reception close the open handoff without a reply. */
async function closedWithoutReply() {
  const [open] = await openHandoffs();
  expectOk(await world.organization.resolveHandoff(world.receptionist, { handoffId: open!.id }));
}

/** Has the next turn hand the conversation off, to the practitioner or to reception. */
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

describe("a reply typed on the practice's phone", () => {
  it("shows in the conversation as sent from the phone, which holds it, and the assistant only judges", async () => {
    await typedOnThePhone("Hola Martina, te escribo desde el consultorio");

    expect((await read()).messages.at(-1)).toMatchObject({
      direction: "outgoing",
      text: "Hola Martina, te escribo desde el consultorio",
      sentBy: null,
      fromPhone: true,
    });
    expect((await read()).hold).toEqual({
      holder: null,
      fromPhone: true,
      heldUntil: Date.now() + 4 * hour,
      mine: false,
    });

    await writes("dale, gracias");
    await turn();

    expect(scriptedModel.turns).toHaveLength(1);
    expect(fakeMeta.textsSent()).toEqual([]);
    expect((await read()).messages.at(-1)).toMatchObject({ judgement: "notForPractitioner" });
  });

  it("sends none of the rest of a split reply once the phone answers, though a reader gives it back meanwhile", async () => {
    await writes("cuándo es mi turno?");
    scriptedModel.script((one) => {
      one.call("judge_messages", { healthQuestion: false, emergency: false });
      return "Hola Martina.\n\nEl lunes a las 09:00.";
    });
    const release = fakeMeta.holdTypingPause(2);
    const ran = turn();
    await fakeMeta.typingPaused(world.organization, 3);

    await typedOnThePhone("Sí, el lunes a las 9.");
    expectOk(await world.organization.returnConversation(world.receptionist, { conversationId }));
    release();
    await ran;

    expect(fakeMeta.textsSent().map((sent) => sent.text)).toEqual(["Hola Martina."]);
  });

  it("drops a reply a check holds for reception once the phone answers during the check, though given back", async () => {
    await writes("me confirmás el horario?");
    scriptedModel.script((one) => {
      one.call("judge_messages", { healthQuestion: false, emergency: false });
      return "Te lo confirmo con judge_messages.";
    });
    let checking!: () => void;
    let release!: () => void;
    const inCheck = new Promise<void>((resolve) => {
      checking = resolve;
    });
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.spyOn(scriptedModel, "checkReply").mockImplementationOnce(async () => {
      checking();
      await released;
      return { clinical: false, otherPatient: false };
    });
    const ran = turn();
    await runInDurableObject(world.organization, () => inCheck);

    await typedOnThePhone("Sí, mañana a las 12.");
    expectOk(await world.organization.returnConversation(world.receptionist, { conversationId }));
    release();
    await ran;

    expect(fakeMeta.textsSent()).toEqual([]);
    expect(await openHandoffs()).toEqual([]);
  });

  it("lets the assistant answer a newer message, though Meta delivers a reply typed before it late", async () => {
    await writes("cuándo es mi turno?");
    scriptedModel.script((one) => {
      one.call("judge_messages", { healthQuestion: false, emergency: false });
      return "Hola Martina.\n\nEl lunes a las 09:00.";
    });
    const release = fakeMeta.holdTypingPause(2);
    const ran = turn();
    await fakeMeta.typingPaused(world.organization, 3);

    await typedOnThePhone("Hola, ¿cómo estás?", Date.now() - 5 * hour);
    release();
    await ran;

    expect(fakeMeta.textsSent().map((sent) => sent.text)).toEqual([
      "Hola Martina.",
      "El lunes a las 09:00.",
    ]);
  });

  it("drops the assistant's reply to a question the phone answered while the model read it, though the patient took back a reaction since", async () => {
    const asked = await writes("cuándo es mi turno?");
    await patientReacts(world.organization, { from: martinaPhone, reactsTo: asked, emoji: "👍" });
    let reading!: () => void;
    let release!: () => void;
    const inModel = new Promise<void>((resolve) => {
      reading = resolve;
    });
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    scriptedModel.script(async (one) => {
      one.call("judge_messages", { healthQuestion: false, emergency: false });
      reading();
      await released;
      return "El lunes a las 09:00.";
    });
    const ran = turn();
    await runInDurableObject(world.organization, () => inModel);

    await typedOnThePhone("Sí, el lunes a las 9.");
    expectOk(await world.organization.returnConversation(world.receptionist, { conversationId }));
    vi.setSystemTime(Date.now() + 1_000);
    await patientReacts(world.organization, { from: martinaPhone, reactsTo: asked, emoji: "" });
    release();
    await ran;

    expect(fakeMeta.textsSent()).toEqual([]);
  });

  it("lets the assistant answer a message that arrived while an inbox reply was sending, though Meta stamps it in that second", async () => {
    expectOk(await world.organization.takeOverConversation(world.receptionist, { conversationId }));
    const sendBegan = Date.now();
    const releaseSend = fakeMeta.holdNext();
    const replying = world.organization.replyToConversation(world.receptionist, {
      conversationId,
      text: "Te confirmo mañana.",
    });
    await fakeMeta.received(world.organization, 1);
    vi.setSystemTime(sendBegan + 600);
    await patientWrites(world.organization, "y a qué hora?", martinaPhone, sendBegan);
    releaseSend();
    expectOk(await replying);
    expectOk(await world.organization.returnConversation(world.receptionist, { conversationId }));
    scriptedModel.script((one) => {
      one.call("judge_messages", { healthQuestion: false, emergency: false });
      return "A las 12:00.";
    });

    await turn();

    expect(fakeMeta.textsSent().map((sent) => sent.text)).toContain("A las 12:00.");
  });

  it("leaves a failed turn's messages to the assistant, which answers an emergency among them", async () => {
    await writes("me caí y me sangra mucho la boca, no para");
    scriptedModel.script(() => {
      throw new Error("The model is overloaded");
    });
    await turn();
    await typedOnThePhone("Ya te llamo.");
    scriptedModel.script((one) => {
      one.call("judge_messages", { healthQuestion: true, emergency: true });
      return "";
    });

    vi.setSystemTime(Date.now() + 2 * 60_000);
    await runDurableObjectAlarm(world.organization);

    expect(fakeMeta.textsSent().map((sent) => sent.text)).toEqual([expect.stringContaining("107")]);
  });

  it("holds it for the return time from when it was typed, as Meta says, not from when it arrived", async () => {
    expectOk(await world.organization.saveReturnTime(adminCaller, { hours: 2 }));

    await typedOnThePhone("Ya te confirmo.", Date.now() - hour);

    expect((await read()).hold?.heldUntil).toBe(Date.now() + hour);
    vi.setSystemTime(Date.now() + hour);
    await runDurableObjectAlarm(world.organization);
    expect((await read()).hold).toBeNull();
  });

  it("holds nothing when Meta delivers it after its return time ended", async () => {
    await typedOnThePhone("Ya te confirmo.", Date.now() - 5 * hour);

    expect((await read()).hold).toBeNull();
    expect((await read()).messages.map((one) => one.text)).toContain("Ya te confirmo.");
  });

  it("does not shorten the phone's hold when an earlier one arrives late", async () => {
    await typedOnThePhone("Ya te confirmo.");
    await typedOnThePhone("Hola", Date.now() - hour);

    expect((await read()).hold?.heldUntil).toBe(Date.now() + 4 * hour);
  });

  it("is kept once when Meta delivers it again", async () => {
    const echo = echoedText("wamid.una-vez", "Ya te confirmo.", whatsappUser(martinaPhone));

    await world.organization.deliverChannelEvents([echo]);
    await world.organization.deliverChannelEvents([echo]);

    expect((await read()).messages.filter((one) => one.text === "Ya te confirmo.")).toHaveLength(1);
  });

  it("takes the conversation from a member who held it, and the member may take it back", async () => {
    expectOk(await world.organization.takeOverConversation(world.receptionist, { conversationId }));

    await typedOnThePhone("Ya te confirmo.");
    expect((await read(world.receptionist)).hold).toMatchObject({ fromPhone: true, mine: false });

    expectOk(await world.organization.takeOverConversation(world.receptionist, { conversationId }));
    expect((await read(world.receptionist)).hold).toMatchObject({
      holder: "Rita Paz",
      fromPhone: false,
      mine: true,
    });
  });

  it("leaves a member the conversation they took after it was typed, when Meta delivers it late", async () => {
    const typedAt = Date.now();
    vi.setSystemTime(typedAt + 60_000);
    expectOk(await world.organization.takeOverConversation(world.receptionist, { conversationId }));

    await typedOnThePhone("Ya te confirmo.", typedAt);

    expect((await read(world.receptionist)).hold).toMatchObject({
      holder: "Rita Paz",
      fromPhone: false,
      mine: true,
      heldUntil: typedAt + 60_000 + 4 * hour,
    });
  });

  it("goes back to the assistant when a reader gives it back", async () => {
    await typedOnThePhone("Ya te confirmo.");

    expectOk(await world.organization.returnConversation(world.receptionist, { conversationId }));

    expect((await read()).hold).toBeNull();
  });

  it("closes an open handoff to reception", async () => {
    await handedOff(false);

    await typedOnThePhone("Hola, decime.");

    expect(await openHandoffs()).toEqual([]);
  });

  it("answers a handoff to reception that waited on a member's hold, which then opens nothing when given back (#597)", async () => {
    expectOk(await world.organization.takeOverConversation(world.receptionist, { conversationId }));
    await handedOff(false);
    expect(await openHandoffs()).toEqual([]);
    vi.setSystemTime(Date.now() + 60_000);

    await typedOnThePhone("Hola, decime.");
    expectOk(await world.organization.returnConversation(world.receptionist, { conversationId }));

    expect(await openHandoffs()).toEqual([]);
  });

  it("deleted, leaves the handoff to reception it answered waiting on the hold its deletion starts (#597)", async () => {
    expectOk(await world.organization.takeOverConversation(world.receptionist, { conversationId }));
    await handedOff(false);
    vi.setSystemTime(Date.now() + 60_000);
    await world.organization.deliverChannelEvents([
      echoedText("wamid.del-telefono", "Hola, decime.", whatsappUser(martinaPhone)),
    ]);
    expectOk(await world.organization.returnConversation(world.receptionist, { conversationId }));
    expect(await openHandoffs()).toEqual([]);

    await world.organization.deliverChannelEvents([
      revoked("wamid.del-telefono", whatsappUser(martinaPhone), { byBusiness: true }),
    ]);

    expect(await openHandoffs()).toEqual([]);
    const told = expectOk(await world.organization.listNotifications(adminCaller));
    expect(told.notifications.filter((one) => one.kind === "handoff")).toEqual([]);
    vi.setSystemTime(Date.now() + 4 * 60 * 60_000);
    await runDurableObjectAlarm(world.organization);
    expect(await openHandoffs()).toMatchObject([
      { reason: "patientAsked", forPractitioner: false },
    ]);
  });

  it("keeps a handoff to reception it answered closed when an earlier inbox reply fails, until it fails too", async () => {
    await handedOff(false);
    expectOk(await world.organization.takeOverConversation(world.receptionist, { conversationId }));
    fakeMeta.answerNextWith(200, {
      messaging_product: "whatsapp",
      contacts: [{ input: "5491155550000", wa_id: "5491155550000" }],
      messages: [{ id: "wamid.desde-el-inbox" }],
    });
    expectOk(
      await world.organization.replyToConversation(world.receptionist, {
        conversationId,
        text: "Ya te ayudo.",
      }),
    );
    await world.organization.deliverChannelEvents([
      echoedText(
        "wamid.desde-el-telefono",
        "Hola, ya te ayudo por acá.",
        whatsappUser(martinaPhone),
      ),
    ]);

    await world.organization.deliverChannelEvents([failed("wamid.desde-el-inbox")]);
    expect(await openHandoffs()).toEqual([]);

    await world.organization.deliverChannelEvents([failed("wamid.desde-el-telefono")]);
    expect(await openHandoffs()).toMatchObject([{ forPractitioner: false }]);
  });

  it("reopens no handoff a newer one replaced when a later phone reply fails", async () => {
    await handedOff(false);
    expectOk(await world.organization.takeOverConversation(world.receptionist, { conversationId }));
    await repliedFromTheInbox("wamid.primera", "Ya te ayudo.");
    expectOk(await world.organization.returnConversation(world.receptionist, { conversationId }));
    await handedOff(false);
    await world.organization.deliverChannelEvents([failed("wamid.primera")]);
    expectOk(await world.organization.takeOverConversation(world.receptionist, { conversationId }));
    await repliedFromTheInbox("wamid.segunda", "Decime.");
    await world.organization.deliverChannelEvents([
      echoedText("wamid.del-telefono", "Hola.", whatsappUser(martinaPhone)),
    ]);

    await world.organization.deliverChannelEvents([failed("wamid.del-telefono")]);

    expect(await openHandoffs()).toEqual([]);
  });

  it("reopens a handoff it answered when it fails, though a newer one opened and closed before the handoff reopened", async () => {
    await handedOff(false);
    expectOk(await world.organization.takeOverConversation(world.receptionist, { conversationId }));
    await repliedFromTheInbox("wamid.primera", "Ya te ayudo.");
    expectOk(await world.organization.returnConversation(world.receptionist, { conversationId }));
    const typedAt = Date.now();
    vi.setSystemTime(typedAt + 60_000);
    await handedOff(false);
    await closedWithoutReply();
    vi.setSystemTime(Date.now() + 60_000);
    await world.organization.deliverChannelEvents([failed("wamid.primera")]);
    // Typed before the newer handoff opened, and delivered once the first reopened.
    await world.organization.deliverChannelEvents([
      echoedText("wamid.del-telefono", "Hola.", whatsappUser(martinaPhone), typedAt),
    ]);
    expect(await openHandoffs()).toEqual([]);

    await world.organization.deliverChannelEvents([failed("wamid.del-telefono")]);

    expect(await openHandoffs()).toMatchObject([{ forPractitioner: false }]);
  });

  it("keeps a handoff it answered closed once a newer one replaced it, though a later inbox reply fails too", async () => {
    await handedOff(false);
    await world.organization.deliverChannelEvents([
      echoedText("wamid.del-telefono", "Hola.", whatsappUser(martinaPhone)),
    ]);
    expectOk(await world.organization.returnConversation(world.receptionist, { conversationId }));
    vi.setSystemTime(Date.now() + 60_000);
    await handedOff(false);
    await closedWithoutReply();
    vi.setSystemTime(Date.now() + 60_000);
    await world.organization.deliverChannelEvents([failed("wamid.del-telefono")]);
    expectOk(await world.organization.takeOverConversation(world.receptionist, { conversationId }));
    await repliedFromTheInbox("wamid.del-inbox", "¿Seguís ahí?");

    await world.organization.deliverChannelEvents([failed("wamid.del-inbox")]);

    expect(await openHandoffs()).toEqual([]);
  });

  it("keeps a handoff it answered closed when it fails, as an inbox reply answered it since", async () => {
    await handedOff(false);
    await world.organization.deliverChannelEvents([
      echoedText("wamid.del-telefono", "Hola.", whatsappUser(martinaPhone)),
    ]);
    expectOk(await world.organization.takeOverConversation(world.receptionist, { conversationId }));
    await repliedFromTheInbox("wamid.del-inbox", "Ya te ayudo.");

    await world.organization.deliverChannelEvents([failed("wamid.del-telefono")]);

    expect(await openHandoffs()).toEqual([]);
  });

  it("reopens a handoff an inbox reply answered when it fails, though the phone replied and deleted it since", async () => {
    await handedOff(false);
    expectOk(await world.organization.takeOverConversation(world.receptionist, { conversationId }));
    await repliedFromTheInbox("wamid.del-inbox", "Ya te ayudo.");
    await world.organization.deliverChannelEvents([
      echoedText("wamid.del-telefono", "Hola.", whatsappUser(martinaPhone)),
    ]);
    await world.organization.deliverChannelEvents([
      revoked("wamid.del-telefono", whatsappUser(martinaPhone), { byBusiness: true }),
    ]);

    await world.organization.deliverChannelEvents([failed("wamid.del-inbox")]);

    expect(await openHandoffs()).toMatchObject([{ forPractitioner: false }]);
  });

  it("reopens the handoff it closed when deleted on the phone", async () => {
    await handedOff(false);
    await world.organization.deliverChannelEvents([
      echoedText("wamid.del-telefono", "Hola.", whatsappUser(martinaPhone)),
    ]);

    await world.organization.deliverChannelEvents([
      revoked("wamid.del-telefono", whatsappUser(martinaPhone), { byBusiness: true }),
    ]);

    expect(await openHandoffs()).toMatchObject([{ forPractitioner: false }]);
  });

  it("keeps the handoff it closed closed when deleted on the phone, as an inbox reply answered it since", async () => {
    await handedOff(false);
    await world.organization.deliverChannelEvents([
      echoedText("wamid.del-telefono", "Hola.", whatsappUser(martinaPhone)),
    ]);
    expectOk(await world.organization.takeOverConversation(world.receptionist, { conversationId }));
    await repliedFromTheInbox("wamid.del-inbox", "Perdón, ya te ayudo.");

    await world.organization.deliverChannelEvents([
      revoked("wamid.del-telefono", whatsappUser(martinaPhone), { byBusiness: true }),
    ]);

    expect(await openHandoffs()).toEqual([]);
  });

  it.each([
    ["before it", false],
    ["with it", true],
  ])(
    "leaves the handoff it would have closed open, with its held reply, when its deletion comes %s",
    async (_when, together) => {
      await handedOff(false);
      await inStorage(world.organization, (database) =>
        database
          .update(handoff)
          .set({ heldReply: "Te espero mañana.", heldBecause: "clinical" })
          .run(),
      );
      const echo = echoedText("wamid.del-telefono", "Hola.", whatsappUser(martinaPhone));
      const deletion = revoked("wamid.del-telefono", whatsappUser(martinaPhone), {
        byBusiness: true,
      });

      if (together) {
        await world.organization.deliverChannelEvents([echo, deletion]);
      } else {
        await world.organization.deliverChannelEvents([deletion]);
        await world.organization.deliverChannelEvents([echo]);
      }

      expect(await openHandoffs()).toMatchObject([{ heldReply: "Te espero mañana." }]);
    },
  );

  it("keeps a handoff it closed closed once a newer one replaced it, when deleted with a later inbox reply's failure", async () => {
    await handedOff(false);
    await world.organization.deliverChannelEvents([
      echoedText("wamid.del-telefono", "Hola.", whatsappUser(martinaPhone)),
    ]);
    expectOk(await world.organization.returnConversation(world.receptionist, { conversationId }));
    vi.setSystemTime(Date.now() + 60_000);
    await handedOff(false);
    await closedWithoutReply();
    vi.setSystemTime(Date.now() + 60_000);
    expectOk(await world.organization.takeOverConversation(world.receptionist, { conversationId }));
    await repliedFromTheInbox("wamid.del-inbox", "¿Seguís ahí?");

    await world.organization.deliverChannelEvents([
      revoked("wamid.del-telefono", whatsappUser(martinaPhone), { byBusiness: true }),
      failed("wamid.del-inbox"),
    ]);

    expect(await openHandoffs()).toEqual([]);
  });

  it("reopens a handoff an inbox reply answered when it fails with the phone's reply deleted in the same delivery", async () => {
    await handedOff(false);
    expectOk(await world.organization.takeOverConversation(world.receptionist, { conversationId }));
    await repliedFromTheInbox("wamid.del-inbox", "Ya te ayudo.");
    await world.organization.deliverChannelEvents([
      echoedText("wamid.del-telefono", "Hola.", whatsappUser(martinaPhone)),
    ]);

    await world.organization.deliverChannelEvents([
      failed("wamid.del-inbox"),
      revoked("wamid.del-telefono", whatsappUser(martinaPhone), { byBusiness: true }),
    ]);

    expect(await openHandoffs()).toMatchObject([{ forPractitioner: false }]);
  });

  it("leaves a handoff to the practitioner open", async () => {
    await handedOff(true);

    await typedOnThePhone("Hola, decime.");

    expect(await openHandoffs()).toMatchObject([{ forPractitioner: true }]);
  });

  it("closes no handoff opened after it was typed", async () => {
    const typedAt = Date.now();
    vi.setSystemTime(typedAt + 60_000);
    await handedOff(false);

    await typedOnThePhone("Hola, decime.", typedAt);

    expect(await openHandoffs()).toHaveLength(1);
  });

  it("to a number with no conversation yet opens one, held by the phone", async () => {
    await typedOnThePhone("Hola, te escribo del consultorio", Date.now(), "+5491166660000");

    const listed = expectOk(await world.organization.listConversations(adminCaller, {}));
    const opened = listed.conversations.find((one) => one.phone === "+5491166660000");
    const conversation = expectOk(
      await world.organization.readConversation(adminCaller, { conversationId: opened!.id }),
    );
    expect(conversation.hold).toMatchObject({ fromPhone: true });
    expect(conversation.messages.map((one) => one.text)).toEqual([
      "Hola, te escribo del consultorio",
    ]);
  });

  it("keeps the status Meta sends with it, and does not count it among the messages Meta bills", async () => {
    const echo = echoedText(
      "wamid.desde-el-telefono",
      "Ya te confirmo.",
      whatsappUser(martinaPhone),
    );
    await world.organization.deliverChannelEvents([
      echo,
      {
        kind: "status",
        whatsappId: echo.whatsappId,
        status: "delivered",
        at: Date.now(),
        recipient: whatsappUser(martinaPhone),
        errors: [],
      },
    ]);

    expect((await read()).messages).toContainEqual(
      expect.objectContaining({ text: "Ya te confirmo.", status: "delivered" }),
    );
    const settings = expectOk(await world.organization.whatsappSettings(adminCaller));
    expect(settings.messages.serviceMessages).toBe(0);
  });

  it("shows a reaction typed on the phone as a message of its own", async () => {
    const thanked = await writes("gracias!");
    await world.organization.deliverChannelEvents([
      {
        ...echoedText("wamid.reaccion", "👍", whatsappUser(martinaPhone)),
        type: "reaction",
        reactsTo: thanked,
      },
    ]);

    expect((await read()).messages.at(-1)).toMatchObject({
      type: "reaction",
      text: "👍",
      fromPhone: true,
    });
  });
});

describe("an emergency while the phone holds the conversation", () => {
  it("gets the emergency reply anyway", async () => {
    await typedOnThePhone("Hola Martina.");
    await writes("me caí y me sangra mucho la boca, no para");
    scriptedModel.script((one) => {
      one.call("judge_messages", { healthQuestion: true, emergency: true });
      return "";
    });

    await turn();

    expect(fakeMeta.textsSent().map((sent) => sent.text)).toEqual([expect.stringContaining("107")]);
  });
});
