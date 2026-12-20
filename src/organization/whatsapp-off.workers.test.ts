import { runDurableObjectAlarm } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  adminCaller,
  afterTheWait,
  at,
  expectOk,
  fakeChannel,
  fakeMeta,
  inStorage,
  patientWrites,
  scriptedModel,
  setUpBookingWorld,
  submitTemplate,
  templateNamed,
} from "#/organization/organization.test-support.ts";
import { notification } from "#/organization/schema.ts";
import { conversation, outboxMessage, whatsappMessage } from "#/organization/whatsapp-schema.ts";

// A deployment with WhatsApp switched off (`WHATSAPP_ENABLED` not "true": the
// `workers-whatsapp-off` project runs this file so). The organization is set
// up as one that sends, its number connected and its booking confirmation
// approved, so only the switch keeps its messages from the patient.

vi.mock(import("#/organization/whatsapp-channel.ts"), () => ({
  channelFor: () => fakeChannel,
}));

vi.mock(import("#/organization/assistant-model.ts"), async (original) => ({
  ...(await original()),
  assistantModelFor: () => scriptedModel,
}));

const martinaPhone = "+5491155550000";

let world: Awaited<ReturnType<typeof setUpBookingWorld>>;
let medicalServiceId: string;
let confirmationId: string;

beforeEach(async () => {
  // A month before the appointments, as the outbox's tests: the alarm fires only when run.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2098-12-01T12:00:00Z"));
  fakeMeta.reset();
  scriptedModel.reset();
  world = await setUpBookingWorld();
  await world.addSchedule({ practitionerId: world.juan.practitionerId });
  medicalServiceId = (await world.addMedicalService(world.juan.practitionerId)).id;
  confirmationId = await templateNamed(world.organization, "Confirmación del turno");
  await world.pickTemplates(medicalServiceId, [confirmationId]);
  await submitTemplate(world.organization, confirmationId, {
    status: "APPROVED",
    metaId: "900000000000001",
    body: "Hola {{paciente}}, te escribimos de {{organizacion}}: tu turno con {{profesional}} quedó reservado para el {{fecha}} a las {{hora}} en {{domicilio}}.",
  });
  fakeMeta.reset();
});

afterEach(() => {
  vi.useRealTimers();
});

function outbox() {
  return inStorage(world.organization, (database) =>
    database
      .select({ kind: outboxMessage.kind, state: outboxMessage.state })
      .from(outboxMessage)
      .all(),
  );
}

function sentToMeta() {
  return fakeMeta.requests.filter((request) => request.url.endsWith("/messages"));
}

/** The messages stored in the object, each one's direction: what the patient wrote and what went back. */
function storedMessages() {
  return inStorage(world.organization, (database) =>
    database.select({ direction: whatsappMessage.direction }).from(whatsappMessage).all(),
  );
}

/** Martina writes, as a number Meta still delivers to: the conversation it is stored in, and the message. */
async function martinaWrites() {
  await patientWrites(world.organization, "hola", martinaPhone);
  return inStorage(world.organization, (database) => {
    const { conversationId } = database
      .select({ conversationId: conversation.id })
      .from(conversation)
      .get()!;
    const { messageId } = database
      .select({ messageId: whatsappMessage.id })
      .from(whatsappMessage)
      .get()!;
    return { conversationId, messageId };
  });
}

async function bookMartina() {
  const patient = await world.addPatient("Martina", martinaPhone);
  return world.book({
    practitionerId: world.juan.practitionerId,
    patientId: patient.id,
    medicalServiceId,
    start: at("12:00"),
    durationMinutes: 30,
  });
}

describe("with WhatsApp switched off", () => {
  it("queues no message to the patient when an appointment is booked", async () => {
    await bookMartina();

    expect(await outbox()).toEqual([]);
  });

  it("queues no message to the patient when staff cancel the appointment", async () => {
    const booked = await bookMartina();

    expectOk(
      await world.organization.cancelAppointment(adminCaller, {
        appointmentId: booked.id,
        cancelledBy: "business",
      }),
    );

    expect(await outbox()).toEqual([]);
  });

  it("sends nothing the outbox already held from before the switch", async () => {
    const booked = await bookMartina();
    await inStorage(world.organization, (database) =>
      database
        .insert(outboxMessage)
        .values({
          kind: "timed",
          templateId: confirmationId,
          appointmentId: booked.id,
          timing: "booking",
          dueAt: Date.now(),
        })
        .run(),
    );

    await runDurableObjectAlarm(world.organization);

    expect(sentToMeta()).toEqual([]);
    expect(await outbox()).toEqual([{ kind: "timed", state: "queued" }]);
  });
});

describe("with WhatsApp switched off, staff", () => {
  it("get no assistant turn on a patient's message, so nothing answers them", async () => {
    await bookMartina();
    await martinaWrites();

    await afterTheWait(world.organization);

    expect(scriptedModel.turns).toEqual([]);
    expect(sentToMeta()).toEqual([]);
  });

  it("store a patient's message without queuing the assistant's turn, so none waits for the switch", async () => {
    await bookMartina();
    await martinaWrites();

    expect(await storedMessages()).toEqual([{ direction: "incoming" }]);
    expect(
      await inStorage(world.organization, (database) =>
        database.select({ assistantDueAt: conversation.assistantDueAt }).from(conversation).all(),
      ),
    ).toEqual([{ assistantDueAt: null }]);
  });

  it("are refused the inbox, a conversation, its handoffs and a message's media", async () => {
    await bookMartina();
    const { conversationId, messageId } = await martinaWrites();

    const refused = { ok: false, reason: "forbidden" };
    expect(await world.organization.listConversations(adminCaller, {})).toEqual(refused);
    expect(await world.organization.readConversation(adminCaller, { conversationId })).toEqual(
      refused,
    );
    expect(await world.organization.listOpenHandoffs(adminCaller, { conversationId })).toEqual(
      refused,
    );
    expect(
      await world.organization.openMessageMedia(adminCaller, { conversationId, messageId }, null),
    ).toEqual(refused);
  });

  it("are refused a reply to a patient, which sends and stores nothing", async () => {
    await bookMartina();
    const { conversationId } = await martinaWrites();

    expect(
      await world.organization.replyToConversation(adminCaller, {
        conversationId,
        text: "Hola Martina",
        takeOver: true,
      }),
    ).toEqual({ ok: false, reason: "forbidden" });

    await runDurableObjectAlarm(world.organization);
    expect(sentToMeta()).toEqual([]);
    expect(await storedMessages()).toEqual([{ direction: "incoming" }]);
    expect(await outbox()).toEqual([]);
  });

  it("see no notification, not even one left from before the switch", async () => {
    const patient = await world.addPatient("Martina", martinaPhone);
    // Every notification tells of WhatsApp or the assistant: one left from when it was on.
    await inStorage(world.organization, (database) =>
      database
        .insert(notification)
        .values({ recipientId: adminCaller.userId, kind: "optOut", patientId: patient.id })
        .run(),
    );

    expect(expectOk(await world.organization.listNotifications(adminCaller)).notifications).toEqual(
      [],
    );
    expect(expectOk(await world.organization.countUnreadNotifications(adminCaller)).count).toBe(0);
  });
});
