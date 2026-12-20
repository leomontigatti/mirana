import { runDurableObjectAlarm } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  adminCaller,
  at,
  expectOk,
  fakeChannel,
  fakeMeta,
  inStorage,
  setUpBookingWorld,
  submitTemplate,
  templateNamed,
} from "#/organization/organization.test-support.ts";
import { outboxMessage } from "#/organization/whatsapp-schema.ts";

// A deployment with WhatsApp switched off (`WHATSAPP_ENABLED` not "true": the
// `workers-whatsapp-off` project runs this file so). The organization is set
// up as one that sends, its number connected and its booking confirmation
// approved, so only the switch keeps its messages from the patient.

vi.mock(import("#/organization/whatsapp-channel.ts"), () => ({
  channelFor: () => fakeChannel,
}));

let world: Awaited<ReturnType<typeof setUpBookingWorld>>;
let medicalServiceId: string;
let confirmationId: string;

beforeEach(async () => {
  // A month before the appointments, as the outbox's tests: the alarm fires only when run.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2098-12-01T12:00:00Z"));
  fakeMeta.reset();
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

async function bookMartina() {
  const patient = await world.addPatient("Martina", "+5491155550000");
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
