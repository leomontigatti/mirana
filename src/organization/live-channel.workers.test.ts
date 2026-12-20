import { userWithPhone } from "#/lib/whatsapp-messages.ts";
import { runDurableObjectAlarm } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { accessChangedCode, liveCallerHeader } from "#/organization/live-channel.ts";
import { openLiveSocket } from "#/organization/live-channel.test-support.ts";
import { notification } from "#/organization/schema.ts";
import { handoff } from "#/organization/whatsapp-schema.ts";
import {
  addMember,
  addRefusedAdmin,
  addStaff,
  adminCaller,
  at,
  expectOk,
  fakeAccounts,
  fakeChannel,
  fakeMeta,
  inStorage,
  setUpBookingWorld,
  submitTemplate,
  templateNamed,
} from "#/organization/organization.test-support.ts";

// The live channel (docs/adr/0016-live-updates-by-signal.md): what a member's open socket
// is told, and who gets one. A signal names topics, never data.

vi.mock(import("#/organization/accounts.ts"), async (original) => ({
  ...(await original()),
  accountsFor: () => fakeAccounts,
}));

vi.mock(import("#/organization/whatsapp-channel.ts"), () => ({
  channelFor: () => fakeChannel,
}));

let world: Awaited<ReturnType<typeof setUpBookingWorld>>;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2098-12-01T12:00:00Z"));
  fakeMeta.reset();
  world = await setUpBookingWorld();
});

afterEach(() => {
  vi.useRealTimers();
});

async function aBookableWorld() {
  await world.addSchedule({ practitionerId: world.juan.practitionerId });
  const medicalService = await world.addMedicalService(world.juan.practitionerId);
  const patient = await world.addPatient("Martina", "+5491155550000");
  return { medicalService, patient };
}

function bookMartina(booking: Awaited<ReturnType<typeof aBookableWorld>>) {
  return world.book({
    practitionerId: world.juan.practitionerId,
    patientId: booking.patient.id,
    medicalServiceId: booking.medicalService.id,
    start: at("12:00"),
    durationMinutes: 30,
  });
}

function patientWrites(text: string) {
  return world.organization.storeWhatsappEvents({
    messages: [
      {
        whatsappId: `wamid.${crypto.randomUUID()}`,
        from: userWithPhone("+5491155550000"),
        sentAt: Date.now(),
        type: "text",
        text,
        payload: "{}",
      },
    ],
    statuses: [],
    templateStatuses: [],
    templateCategories: [],
    numberEvents: [],
  });
}

describe("a socket opened as an active member", () => {
  it("hears calendar and toReschedule after another member books", async () => {
    const booking = await aBookableWorld();
    const admin = await openLiveSocket(world.organization, adminCaller);

    await bookMartina(booking);

    expect(await admin.next()).toEqual(expect.arrayContaining(["calendar", "toReschedule"]));
  });

  it("hears calendar and toReschedule after another member changes an appointment's status", async () => {
    const booking = await aBookableWorld();
    const booked = await bookMartina(booking);
    const admin = await openLiveSocket(world.organization, adminCaller);

    expectOk(
      await world.organization.changeAppointmentStatus(world.receptionist, {
        appointmentId: booked.id,
        status: "confirmed",
      }),
    );

    expect(await admin.next()).toEqual(expect.arrayContaining(["calendar", "toReschedule"]));
  });

  it("hears patientPage when an admin removes them from a patient's editors", async () => {
    const patient = await world.addPatient("Martina", "+5491155550000");
    const juan = await openLiveSocket(world.organization, world.juan.caller);

    expectOk(
      await world.organization.removePatientEditor(adminCaller, {
        patientId: patient.id,
        editorId: world.juan.caller.userId,
      }),
    );

    expect(await juan.next()).toEqual(["patientPage"]);
  });

  it("hears inbox when another member takes a conversation over", async () => {
    expectOk(await patientWrites("Hola"));
    const [conversation] = expectOk(
      await world.organization.listConversations(world.receptionist, {}),
    ).conversations;
    const admin = await openLiveSocket(world.organization, adminCaller);

    expectOk(
      await world.organization.takeOverConversation(world.receptionist, {
        conversationId: conversation!.id,
      }),
    );

    expect(await admin.next()).toContain("inbox");
  });

  it("hears inbox when a patient's message arrives through the webhook", async () => {
    const admin = await openLiveSocket(world.organization, adminCaller);

    expectOk(await patientWrites("Hola"));

    expect(await admin.next()).toContain("inbox");
  });

  it("hears inbox when the alarm gives an expired hold back to the assistant", async () => {
    expectOk(await patientWrites("Hola"));
    const [conversation] = expectOk(
      await world.organization.listConversations(world.receptionist, {}),
    ).conversations;
    expectOk(
      await world.organization.takeOverConversation(world.receptionist, {
        conversationId: conversation!.id,
      }),
    );
    const admin = await openLiveSocket(world.organization, adminCaller);

    vi.setSystemTime(Date.now() + 4 * 60 * 60_000 + 1);
    await runDurableObjectAlarm(world.organization);

    expect(await admin.next()).toContain("inbox");
  });

  it("hears nothing when the alarm gives no hold back", async () => {
    const booking = await aBookableWorld();
    expectOk(await patientWrites("Hola"));
    const [conversation] = expectOk(
      await world.organization.listConversations(world.receptionist, {}),
    ).conversations;
    expectOk(
      await world.organization.takeOverConversation(world.receptionist, {
        conversationId: conversation!.id,
      }),
    );
    const admin = await openLiveSocket(world.organization, adminCaller);

    await runDurableObjectAlarm(world.organization);
    await bookMartina(booking);

    expect(await admin.next()).toEqual(expect.arrayContaining(["calendar", "toReschedule"]));
  });

  it("hears inbox when the alarm's job sends a queued message", async () => {
    const booking = await aBookableWorld();
    const confirmationId = await templateNamed(world.organization, "Confirmación del turno");
    await world.pickTemplates(booking.medicalService.id, [confirmationId]);
    await submitTemplate(world.organization, confirmationId, {
      status: "APPROVED",
      metaId: "900000000000001",
    });
    await bookMartina(booking);
    const admin = await openLiveSocket(world.organization, adminCaller);

    vi.setSystemTime(at("12:00").getTime() - 60 * 60_000);
    await runDurableObjectAlarm(world.organization);

    expect(await admin.next()).toContain("inbox");
  });

  it("hears notifications when Meta stops a template", async () => {
    const confirmationId = await templateNamed(world.organization, "Confirmación del turno");
    await submitTemplate(world.organization, confirmationId, {
      status: "APPROVED",
      metaId: "900000000000001",
    });
    const admin = await openLiveSocket(world.organization, adminCaller);

    expectOk(
      await world.organization.storeWhatsappEvents({
        messages: [],
        statuses: [],
        templateStatuses: [{ metaId: "900000000000001", status: "paused", reason: null }],
        templateCategories: [],
        numberEvents: [],
      }),
    );

    expect(await admin.next()).toContain("notifications");
  });

  it("hears notifications when a member's notification is marked read", async () => {
    const admin = await openLiveSocket(world.organization, adminCaller);
    const [made] = await inStorage(world.organization, (database) =>
      database
        .insert(notification)
        .values({ recipientId: adminCaller.userId, kind: "appointmentBooked" })
        .returning({ id: notification.id })
        .all(),
    );

    expectOk(
      await world.organization.markNotificationRead(adminCaller, { notificationId: made!.id }),
    );

    expect(await admin.next()).toEqual(["notifications"]);
  });

  it("hears notifications when a handoff's held reply is dropped, which writes no notification", async () => {
    expectOk(await patientWrites("Hola"));
    const [conversation] = expectOk(
      await world.organization.listConversations(world.receptionist, {}),
    ).conversations;
    const [held] = await inStorage(world.organization, (database) =>
      database
        .insert(handoff)
        .values({
          conversationId: conversation!.id,
          reason: "patientAsked",
          forPractitioner: false,
          heldReply: "Ya te confirmo el turno.",
          heldBecause: "internals",
        })
        .returning({ id: handoff.id })
        .all(),
    );
    const admin = await openLiveSocket(world.organization, adminCaller);

    expectOk(await world.organization.dropHeldReply(world.receptionist, { handoffId: held!.id }));

    expect(await admin.next()).toContain("notifications");
  });

  it("hears nothing after a call that only reads", async () => {
    const admin = await openLiveSocket(world.organization, adminCaller);

    expectOk(await world.organization.getCalendarWeek(adminCaller, { date: "2099-01-05" }));
    expectOk(await world.organization.countToReschedule(adminCaller));
    expectOk(await patientWrites("Hola"));

    expect(await admin.next()).toEqual(["inbox"]);
  });

  it("hears a signal for each call, not one for several", async () => {
    const admin = await openLiveSocket(world.organization, adminCaller);

    expectOk(await patientWrites("Hola"));
    expectOk(await patientWrites("¿Hay turnos?"));

    expect(await admin.next()).toEqual(["inbox"]);
    expect(await admin.next()).toEqual(["inbox"]);
  });

  it("is closed when its member is deactivated", async () => {
    const reception = await openLiveSocket(world.organization, world.receptionist);

    expectOk(
      await world.organization.setMemberActive(adminCaller, {
        memberId: world.receptionist.userId,
        active: false,
      }),
    );

    expect(await reception.closed).toBe(accessChangedCode);
  });

  it("is closed when an admin sets its member's starting password", async () => {
    const reception = await openLiveSocket(world.organization, world.receptionist);

    expectOk(
      await world.organization.setStartingPassword(adminCaller, {
        memberId: world.receptionist.userId,
        password: "another-start",
      }),
    );

    expect(await reception.closed).toBe(accessChangedCode);
  });

  it("is closed when its member's roles change, and not when another's do", async () => {
    const bystander = await addStaff(world.organization, "Otra Persona", ["receptionist"]);
    const reception = await openLiveSocket(world.organization, world.receptionist);
    const other = await openLiveSocket(world.organization, bystander.caller);

    expectOk(
      await world.organization.updateMember(adminCaller, {
        memberId: world.receptionist.userId,
        roles: ["admin", "receptionist"],
      }),
    );
    expectOk(await patientWrites("Hola"));

    expect(await reception.closed).toBe(accessChangedCode);
    expect(await other.next()).toEqual(["calendar", "inbox", "toReschedule"]);
    expect(await other.next()).toEqual(["inbox"]);
  });
});

describe("a request for a socket", () => {
  const upgrade = { upgrade: "websocket" };

  it("gets none with no member behind it", async () => {
    const response = await world.organization.fetch("https://organization.test/live", {
      headers: upgrade,
    });

    expect(response.status).toBe(401);
    expect(response.webSocket).toBeNull();
  });

  it("gets none for a user who is not a member", async () => {
    const response = await world.organization.fetch("https://organization.test/live", {
      headers: { ...upgrade, [liveCallerHeader]: "user-stranger" },
    });

    expect(response.status).toBe(401);
    expect(response.webSocket).toBeNull();
  });

  it("gets none for a deactivated member", async () => {
    const gone = await addMember(world.organization, ["receptionist"]);
    expectOk(
      await world.organization.setMemberActive(adminCaller, {
        memberId: gone.userId,
        active: false,
      }),
    );

    const response = await world.organization.fetch("https://organization.test/live", {
      headers: { ...upgrade, [liveCallerHeader]: gone.userId },
    });

    expect(response.status).toBe(401);
  });

  it("gets none for a member who must change their password", async () => {
    const held = await addRefusedAdmin(world.organization, "mustChangePassword");

    const response = await world.organization.fetch("https://organization.test/live", {
      headers: { ...upgrade, [liveCallerHeader]: held.userId },
    });

    expect(response.status).toBe(401);
    expect(response.webSocket).toBeNull();
  });

  it("is refused when it is not a WebSocket upgrade", async () => {
    const response = await world.organization.fetch("https://organization.test/live", {
      headers: { [liveCallerHeader]: adminCaller.userId },
    });

    expect(response.status).toBe(426);
  });
});
