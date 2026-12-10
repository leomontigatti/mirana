import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import type { ChannelEvent } from "@underthing/contract";

import {
  adminCaller,
  expectOk,
  fakeMeta,
  setUpBookingWorld,
  submitTemplate,
  templateNamed,
} from "#/organization/organization.test-support.ts";

// Meta repeats a whole webhook call when one customer of it fails, so an older
// event about a template or the number can arrive after a newer one (contract
// 1.1, `EventTime`). The organization keeps, per thing an event updates, the
// newest Meta time it applied, drops one strictly older, and applies a tie in
// the order it arrives.

vi.mock(import("#/organization/graph-api.ts"), async (original) => {
  const actual = await original();
  return {
    ...actual,
    whatsappCloudFor: (connection) => actual.whatsappCloudFor(connection, fakeMeta.fetch),
    metaSignupFor: () => actual.metaSignupFor(fakeMeta.signupSettings, fakeMeta.fetch),
    configuredWhatsappSettings: () => fakeMeta.settings,
  };
});

const second = 1000;

let world: Awaited<ReturnType<typeof setUpBookingWorld>>;
let at: number;

function delivered(...events: ChannelEvent[]) {
  return world.organization.deliverChannelEvents(events);
}

async function settings() {
  return expectOk(await world.organization.whatsappSettings(adminCaller));
}

async function notificationKinds() {
  const listed = expectOk(await world.organization.listNotifications(adminCaller));
  return listed.notifications.map((one) => one.kind);
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2098-12-01T12:00:00Z"));
  fakeMeta.reset();
  world = await setUpBookingWorld();
  at = Date.now() - 60 * second;
});

afterEach(() => {
  vi.useRealTimers();
});

describe("a repeated older event about the number", () => {
  it("disables no account Meta reinstated since, and warns nobody again", async () => {
    await delivered({ kind: "disabled", at });
    await delivered({ kind: "reinstated", at: at + second });

    await delivered({ kind: "disabled", at });

    expect((await settings()).hold).toBeNull();
    expect(await notificationKinds()).toEqual(["numberDisabled"]);
  });

  it("is still applied when it updates another thing than the newer one", async () => {
    await delivered({ kind: "restricted", until: null, at: at + second });

    await delivered({ kind: "disabled", at });

    expect((await settings()).hold).toMatchObject({ reason: "disabled" });
  });

  it("is applied on a tie, in the order the events arrive", async () => {
    await delivered({ kind: "restricted", until: null, at });

    await delivered({ kind: "unrestricted", at }, { kind: "restricted", until: null, at });

    expect((await settings()).hold).toMatchObject({ reason: "restricted" });
  });
});

describe("a repeated older event about a template", () => {
  it("gives back no status Meta changed since", async () => {
    const templateId = await templateNamed(world.organization, "Confirmación del turno");
    await submitTemplate(world.organization, templateId, {
      status: "PENDING",
      metaId: "900000000000001",
    });
    const rejected = {
      kind: "templateStatus",
      metaId: "900000000000001",
      event: "REJECTED",
      reason: "INVALID_FORMAT",
      at,
    } as const;
    await delivered(rejected);
    await delivered({ ...rejected, event: "APPROVED", reason: null, at: at + second });

    await delivered(rejected);

    const template = (await settings()).templates.find((one) => one.id === templateId);
    expect(template?.versions).toEqual([expect.objectContaining({ status: "approved" })]);
  });
});

describe("restrictions of other kinds", () => {
  const replies = { type: "RESTRICTED_CUSTOMER_INITIATED_MESSAGING", until: null };

  it("warn every admin of each new one, once", async () => {
    await delivered({ kind: "otherRestrictions", restrictions: [replies], at });

    await delivered({ kind: "otherRestrictions", restrictions: [replies], at: at + second });

    const listed = expectOk(await world.organization.listNotifications(adminCaller));
    expect(listed.notifications).toEqual([
      expect.objectContaining({
        kind: "numberOtherRestricted",
        detail: "RESTRICTED_CUSTOMER_INITIATED_MESSAGING",
        until: null,
      }),
    ]);
  });

  it("warn again once Meta lifted one and put it back", async () => {
    await delivered({ kind: "otherRestrictions", restrictions: [replies], at });
    await delivered({ kind: "otherRestrictions", restrictions: [], at: at + second });

    await delivered({ kind: "otherRestrictions", restrictions: [replies], at: at + 2 * second });

    expect(await notificationKinds()).toEqual(["numberOtherRestricted", "numberOtherRestricted"]);
  });

  it("are not put back by a repeated older update", async () => {
    await delivered({ kind: "otherRestrictions", restrictions: [replies], at });
    await delivered({ kind: "otherRestrictions", restrictions: [], at: at + second });

    await delivered({ kind: "otherRestrictions", restrictions: [replies], at });

    expect(await notificationKinds()).toEqual(["numberOtherRestricted"]);
  });
});
