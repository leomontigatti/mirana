import { runDurableObjectAlarm } from "cloudflare:test";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  adminCaller,
  addStaff,
  connectAnotherAccount,
  expectOk,
  fakeChannel,
  fakeMeta,
  inStorage,
  metaBusinessAccountId,
  scriptedModel,
  setUpBookingWorld,
  submitTemplate,
  templateNamed,
} from "#/organization/organization.test-support.ts";
import type { OrganizationStub } from "#/organization/organization.test-support.ts";
import { schedule } from "#/organization/schema.ts";
import { whatsappConnection } from "#/organization/whatsapp-number-schema.ts";

// What the assistant can do and what blocks the rest (#598): the checklist the
// WhatsApp settings show, and the notification that keeps it in front of the
// admins after a number is connected.

vi.mock(import("#/organization/whatsapp-channel.ts"), () => ({
  channelFor: () => fakeChannel,
}));

vi.mock(import("#/organization/assistant-model.ts"), async (original) => ({
  ...(await original()),
  assistantModelFor: () => scriptedModel,
}));

type World = Awaited<ReturnType<typeof setUpBookingWorld>>;

/** A Monday the booking window reaches from the dates these tests run at, unlike the world's default 2099 start. */
const running = "2026-01-05";
let world: World;

beforeEach(async () => {
  fakeMeta.reset();
  scriptedModel.reset();
  world = await setUpBookingWorld();
});

afterEach(() => {
  vi.useRealTimers();
});

async function assistant(organization: OrganizationStub = world.organization) {
  return expectOk(await organization.whatsappSettings(adminCaller)).assistant;
}

/** The event templates the outbox sends, approved by Meta as `${idPrefix}-0`, `-1`… */
async function approveEventTemplates(idPrefix = "event") {
  for (const [index, id] of [
    "turno_movido",
    "turno_no_disponible",
    "reabrir_conversacion",
  ].entries()) {
    await submitTemplate(world.organization, id, {
      status: "APPROVED",
      metaId: `${idPrefix}-${index}`,
    });
  }
}

/** Everything the assistant needs: Juan's medical service with a schedule, a contact who keeps records, the event templates. */
async function everythingReady() {
  await world.addMedicalService(world.juan.practitionerId);
  await world.addSchedule({ practitionerId: world.juan.practitionerId, firstDate: running });
  expectOk(
    await world.organization.saveHandoffContacts(adminCaller, {
      memberIds: [world.juan.caller.userId],
    }),
  );
  await approveEventTemplates();
}

describe("booking by WhatsApp", () => {
  it("fails with no medical service patients can book by WhatsApp", async () => {
    expect((await assistant()).booking).toEqual({ status: "fail", services: 0, practitioners: 0 });
  });

  it("passes when every bookable medical service's practitioner has a schedule, counting them", async () => {
    await world.addMedicalService(world.juan.practitionerId);
    await world.addMedicalService(world.lucia.practitionerId);
    await world.addSchedule({ practitionerId: world.juan.practitionerId, firstDate: running });
    await world.addSchedule({
      practitionerId: world.lucia.practitionerId,
      weekdays: [2],
      firstDate: running,
    });

    expect((await assistant()).booking).toEqual({ status: "ok", services: 2, practitioners: 2 });
  });

  it("warns when a bookable medical service's practitioner has no schedule still running", async () => {
    await world.addMedicalService(world.juan.practitionerId);
    await world.addMedicalService(world.lucia.practitionerId);
    await world.addSchedule({ practitionerId: world.juan.practitionerId, firstDate: running });
    const ended = await world.addSchedule({
      practitionerId: world.lucia.practitionerId,
      weekdays: [2],
    });
    await inStorage(world.organization, (database) =>
      database
        .update(schedule)
        .set({ firstDate: "2020-01-06", lastDate: "2020-02-03" })
        .where(eq(schedule.id, ended.id))
        .run(),
    );

    expect((await assistant()).booking).toEqual({ status: "warn", services: 1, practitioners: 1 });
  });

  it("leaves out a medical service switched off for WhatsApp", async () => {
    const offline = await world.addMedicalService(world.juan.practitionerId);
    expectOk(
      await world.organization.updateMedicalService(adminCaller, {
        medicalServiceId: offline.id,
        name: offline.name,
        durationMinutes: offline.durationMinutes,
        rescheduleCutoffHours: offline.rescheduleCutoffHours,
        whatsappBooking: false,
        templateIds: [],
      }),
    );
    await world.addSchedule({ practitionerId: world.juan.practitionerId, firstDate: running });

    expect((await assistant()).booking).toEqual({ status: "fail", services: 0, practitioners: 0 });
  });

  it("leaves out a deactivated practitioner's medical service", async () => {
    await world.addMedicalService(world.lucia.practitionerId);
    await world.addSchedule({ practitionerId: world.lucia.practitionerId, firstDate: running });
    expectOk(
      await world.organization.setMemberActive(adminCaller, {
        memberId: world.lucia.caller.userId,
        active: false,
      }),
    );

    expect((await assistant()).booking).toEqual({ status: "fail", services: 0, practitioners: 0 });
  });

  it("leaves out a schedule that starts after the booking window", async () => {
    await world.addMedicalService(world.juan.practitionerId);
    await world.addSchedule({ practitionerId: world.juan.practitionerId });

    expect((await assistant()).booking).toEqual({ status: "fail", services: 0, practitioners: 0 });
  });

  it("counts a schedule starting on the booking window's last day only if it opens before the window closes", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // Sixty days on from noon of Thursday 8 January is noon of Monday 9 March.
    vi.setSystemTime(new Date("2026-01-08T15:00:00Z"));
    await world.addMedicalService(world.juan.practitionerId);
    await world.addMedicalService(world.lucia.practitionerId);
    await world.addSchedule({ practitionerId: world.juan.practitionerId, firstDate: "2026-03-09" });
    await world.addSchedule({
      practitionerId: world.lucia.practitionerId,
      firstDate: "2026-03-09",
      startTime: "13:00",
      endTime: "15:00",
    });

    expect((await assistant()).booking).toEqual({ status: "warn", services: 1, practitioners: 1 });
  });

  it("leaves out a schedule in a deactivated room", async () => {
    await world.addMedicalService(world.juan.practitionerId);
    await world.addSchedule({ practitionerId: world.juan.practitionerId, firstDate: running });
    expectOk(
      await world.organization.setRoomActive(adminCaller, { id: world.room.id, active: false }),
    );

    expect((await assistant()).booking).toEqual({ status: "fail", services: 0, practitioners: 0 });
  });
});

describe("the handoff contacts", () => {
  it("fail while no active practitioner keeps clinical records", async () => {
    for (const one of [world.juan, world.lucia]) {
      expectOk(
        await world.organization.setMemberActive(adminCaller, {
          memberId: one.caller.userId,
          active: false,
        }),
      );
    }

    expect((await assistant()).handoff).toBe("fail");
  });

  it("warn while none is picked, and pass once one is", async () => {
    expect((await assistant()).handoff).toBe("warn");

    expectOk(
      await world.organization.saveHandoffContacts(adminCaller, {
        memberIds: [world.lucia.caller.userId],
      }),
    );

    expect((await assistant()).handoff).toBe("ok");
  });
});

describe("the templates", () => {
  it("fail until Meta approves every event template the outbox sends", async () => {
    await submitTemplate(world.organization, "turno_movido", { status: "APPROVED", metaId: "e-1" });
    await submitTemplate(world.organization, "turno_no_disponible", {
      status: "APPROVED",
      metaId: "e-2",
    });

    expect((await assistant()).templates).toBe("fail");

    await submitTemplate(world.organization, "reabrir_conversacion", {
      status: "APPROVED",
      metaId: "e-3",
    });

    expect((await assistant()).templates).toBe("ok");
  });

  it("fail again once the number moves to another Business account, until that account approves them (#618)", async () => {
    await approveEventTemplates();
    expect((await assistant()).templates).toBe("ok");

    await connectAnotherAccount(world.organization);

    expect((await assistant()).templates).toBe("fail");

    await approveEventTemplates("on-new-account");

    expect((await assistant()).templates).toBe("ok");
  });

  it("warn while a template a medical service picks waits for Meta's approval", async () => {
    await approveEventTemplates();
    const service = await world.addMedicalService(world.juan.practitionerId);
    const reminder = await templateNamed(world.organization, "Recordatorio con confirmación");
    await submitTemplate(world.organization, reminder, { status: "PENDING", metaId: "r-1" });
    await world.pickTemplates(service.id, [reminder]);

    expect((await assistant()).templates).toBe("warn");
  });
});

describe("the number and the model", () => {
  it("pass while the number is connected and the model has its key", async () => {
    const { number, model } = await assistant();

    expect({ number, model }).toEqual({ number: "ok", model: "ok" });
  });

  it("fail the number once it is disconnected", async () => {
    expectOk(await world.organization.disconnectWhatsapp(adminCaller));

    expect((await assistant()).number).toBe("fail");
  });

  it("fail the model without its key", async () => {
    scriptedModel.hasApiKey = false;

    expect((await assistant()).model).toBe("fail");
  });
});

/** The assistant-setup notifications as `caller` lists them. */
async function setupNotifications(caller: { userId: string } = adminCaller) {
  const listed = expectOk(await world.organization.listNotifications(caller));
  return listed.notifications.filter((one) => one.kind === "assistantSetup");
}

/** Has the admin connect a number again, as Embedded Signup completes. */
async function reconnect() {
  expectOk(await world.organization.disconnectWhatsapp(adminCaller));
  const { phoneNumberId, businessAccountId } = fakeMeta.signupNumber;
  expectOk(
    await world.organization.connectWhatsapp(adminCaller, {
      mode: "cloudApi",
      code: "signup-code",
      phoneNumberId,
      businessAccountId,
    }),
  );
}

describe("the assistant-setup notification", () => {
  it("goes to every active admin when a number is connected with something still missing", async () => {
    const secondAdmin = await addStaff(world.organization, "Marta Ruiz", ["admin"]);

    await reconnect();

    expect(await setupNotifications()).toMatchObject([{ read: false, resolved: false }]);
    expect(await setupNotifications(secondAdmin.caller)).toHaveLength(1);
    expect(await setupNotifications(world.receptionist)).toEqual([]);
  });

  it("does not go when the number is connected with everything in place", async () => {
    await everythingReady();
    // The account the templates were approved on: another one would have none approved (#618).
    fakeMeta.signupNumber = { ...fakeMeta.signupNumber, businessAccountId: metaBusinessAccountId };

    await reconnect();

    expect(await setupNotifications()).toEqual([]);
  });

  it("goes to the admins when Meta brings back a number it took away", async () => {
    await inStorage(world.organization, (database) =>
      database.update(whatsappConnection).set({ mode: "coexistence" }).run(),
    );
    // Both in one delivery: the number is connected before and after it, and came back all the same.
    expectOk(
      await world.organization.deliverChannelEvents([
        { kind: "accountOffboarded", at: 10_000 },
        { kind: "accountReconnected", at: 20_000 },
      ]),
    );

    expect(await setupNotifications()).toMatchObject([{ read: false, resolved: false }]);
  });

  it("comes back unread a day later while something is still missing, and is resolved once nothing is", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-01-05T12:00:00Z"));
    await reconnect();
    const [sent] = await setupNotifications();
    expectOk(
      await world.organization.markNotificationRead(adminCaller, { notificationId: sent!.id }),
    );

    vi.setSystemTime(new Date("2026-01-06T12:00:01Z"));
    await runDurableObjectAlarm(world.organization);

    expect(await setupNotifications()).toMatchObject([
      { id: sent!.id, read: false, resolved: false, createdAt: Date.parse("2026-01-06T12:00:01Z") },
    ]);

    await everythingReady();
    vi.setSystemTime(new Date("2026-01-07T12:00:02Z"));
    await runDurableObjectAlarm(world.organization);

    expect(await setupNotifications()).toMatchObject([{ id: sent!.id, resolved: true }]);
  });
});
