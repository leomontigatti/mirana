import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import type { ChannelEvent, NotConnected } from "@underthing/contract";

import type { Role } from "#/lib/access.ts";

import {
  addMember,
  addRefusedAdmin,
  adminCaller,
  expectOk,
  fakeChannel,
  fakeMeta,
  inObject,
  inStorage,
  metaBusinessToken,
  setUpTestOrganization,
} from "#/organization/organization.test-support.ts";
import type { OrganizationStub } from "#/organization/organization.test-support.ts";
import { auditLog } from "#/organization/schema.ts";
import { whatsappConnection } from "#/organization/whatsapp-number-schema.ts";

// Embedded Signup's completion, through the object, with underthing's channel
// faked over the fake Meta (`fake-channel.test-support.ts`): what the object
// keeps of the connection the channel answered, and what it sends with it.
vi.mock(import("#/organization/whatsapp-channel.ts"), () => ({
  channelFor: () => fakeChannel,
}));

let organization: OrganizationStub;
let organizationId: string;

/** What the signup popup returns for the fake Meta's account when the practice shares its WhatsApp Business app's number. */
function appCompletion() {
  const { businessAccountId } = fakeMeta.signupNumber;
  return { mode: "coexistence", code: "signup-code", businessAccountId } as const;
}

/** What the signup popup returns for the fake Meta's number. */
function completion() {
  const { phoneNumberId, businessAccountId } = fakeMeta.signupNumber;
  return { mode: "cloudApi", code: "signup-code", phoneNumberId, businessAccountId } as const;
}

const confirmation = {
  templateId: "turno_movido",
  settings: null,
  body: "Hola {{paciente}}, tu turno con {{profesional}} es el {{fecha}} a las {{hora}}. Consultorios Prueba",
} as const;

/** A call to Meta through the channel: an admin submitting a template. */
function callMeta() {
  return organization.editTemplate(adminCaller, confirmation);
}

async function connection() {
  return expectOk(await organization.whatsappSettings(adminCaller)).connection;
}

function storedConnection() {
  return inStorage(organization, (database) => database.select().from(whatsappConnection).get());
}

/** The `tokenRefused` events the channel would deliver to this organization, delivered. */
async function deliverRefusedTokens() {
  const events = fakeChannel.refusedTokens
    .filter((refused) => refused.customerId === organizationId)
    .map((refused) => refused.event);
  expectOk(await organization.deliverChannelEvents(events));
}

beforeEach(async () => {
  vi.restoreAllMocks();
  fakeMeta.reset();
  // A real practice: no test number stands in for its own.
  fakeMeta.settings = {};
  ({ organization, organizationId } = await setUpTestOrganization());
  await inStorage(organization, (database) => database.delete(whatsappConnection).run());
});

describe("connecting the organization's number", () => {
  it("keeps the number the channel connected, with Meta's messaging limit, and no token", async () => {
    expect(await connection()).toBeNull();

    expect(await organization.connectWhatsapp(adminCaller, completion())).toEqual({ ok: true });

    expect(await connection()).toMatchObject({
      displayNumber: "+54 9 351 555-0100",
      messagingLimit: "TIER_250",
      state: "connected",
      failureReason: null,
    });
    const stored = await storedConnection();
    expect(stored).toMatchObject({
      mode: "cloudApi",
      phoneNumberId: fakeMeta.signupNumber.phoneNumberId,
      businessAccountId: fakeMeta.signupNumber.businessAccountId,
      connectedAt: (await fakeChannel.connection(organizationId))?.connectedAt,
    });
    expect(JSON.stringify(stored)).not.toContain(metaBusinessToken);
    expect(JSON.stringify(await organization.whatsappSettings(adminCaller))).not.toContain(
      metaBusinessToken,
    );
  });

  it("connects the WhatsApp Business app's number, named by its account alone, without registering it", async () => {
    expect(await organization.connectWhatsapp(adminCaller, appCompletion())).toEqual({ ok: true });

    expect(await connection()).toMatchObject({
      mode: "coexistence",
      displayNumber: "+54 9 351 555-0100",
      state: "connected",
    });
    expect(await storedConnection()).toMatchObject({
      mode: "coexistence",
      phoneNumberId: fakeMeta.signupNumber.phoneNumberId,
    });
    expect(fakeMeta.requests.filter((request) => request.url.endsWith("/register"))).toEqual([]);
  });

  it("keeps the app's number the channel connected when its answer is lost on the way back", async () => {
    const finish = fakeChannel.finishSignup.bind(fakeChannel);
    vi.spyOn(fakeChannel, "finishSignup").mockImplementationOnce(async (...args) => {
      await finish(...args);
      throw new Error("Network connection lost.");
    });

    expect(await organization.connectWhatsapp(adminCaller, appCompletion())).toEqual({ ok: true });

    expect(await connection()).toMatchObject({ mode: "coexistence", state: "connected" });
  });

  it("connects the app's number in place of a new one only once that one is disconnected", async () => {
    expectOk(await organization.connectWhatsapp(adminCaller, completion()));

    expect(await organization.connectWhatsapp(adminCaller, appCompletion())).toEqual({
      ok: false,
      reason: "modeChanges",
    });
    expect(await connection()).toMatchObject({ mode: "cloudApi", state: "connected" });

    expectOk(await organization.disconnectWhatsapp(adminCaller));
    expect(await organization.connectWhatsapp(adminCaller, appCompletion())).toEqual({ ok: true });
    expect(await connection()).toMatchObject({ mode: "coexistence" });
  });

  it("refuses the app's number when the account Meta signed up has no number", async () => {
    expect(
      await organization.connectWhatsapp(adminCaller, {
        ...appCompletion(),
        businessAccountId: "999999999999999",
      }),
    ).toEqual({ ok: false, reason: "numberNotInAccount" });
    expect(await connection()).toBeNull();
  });

  it("does not take a new number the channel connected for the app's number a lost answer asked for", async () => {
    const finish = fakeChannel.finishSignup.bind(fakeChannel);
    vi.spyOn(fakeChannel, "finishSignup").mockImplementationOnce(async (customerId, asked) => {
      await finish(customerId, {
        ...completion(),
        ...asked,
        mode: "cloudApi",
        phoneNumberId: fakeMeta.signupNumber.phoneNumberId,
      });
      throw new Error("Network connection lost.");
    });

    await inObject(organization, (instance) =>
      expect(instance.connectWhatsapp(adminCaller, appCompletion())).rejects.toThrow(
        "Network connection lost.",
      ),
    );
  });

  it("calls the channel as the organization, which reaches the connected number's account", async () => {
    expectOk(await organization.connectWhatsapp(adminCaller, completion()));
    fakeMeta.requests = [];
    fakeMeta.answerWith(200, { id: "594425479261596", status: "PENDING", category: "UTILITY" });

    expectOk(await callMeta());

    expect(fakeMeta.requests.filter((request) => request.method === "POST")).toMatchObject([
      {
        url: `https://graph.facebook.com/v26.0/${fakeMeta.signupNumber.businessAccountId}/message_templates`,
        authorization: `Bearer ${metaBusinessToken}`,
      },
    ]);
  });

  it("refuses a number the channel connected for another organization, and stores nothing", async () => {
    const other = await setUpTestOrganization();
    expectOk(await other.organization.connectWhatsapp(adminCaller, completion()));

    expect(await organization.connectWhatsapp(adminCaller, completion())).toEqual({
      ok: false,
      reason: "numberTaken",
    });

    expect(await connection()).toBeNull();
  });

  it("refuses a number the account Meta signed up does not have", async () => {
    expect(
      await organization.connectWhatsapp(adminCaller, { ...completion(), phoneNumberId: "42" }),
    ).toEqual({ ok: false, reason: "numberNotInAccount" });

    expect(await connection()).toBeNull();
  });

  it("saves nothing when Meta refuses, and gives Meta's words", async () => {
    fakeMeta.signupRefusals.register = {
      status: 400,
      body: { error: { message: "Meta says no", code: 100 } },
    };

    expect(await organization.connectWhatsapp(adminCaller, completion())).toEqual({
      ok: false,
      reason: "metaRefused",
      metaError: { code: 100, message: "Meta says no" },
    });

    expect(await connection()).toBeNull();
  });

  it("keeps the number it had connected when connecting another fails", async () => {
    expectOk(await organization.connectWhatsapp(adminCaller, completion()));
    const first = fakeMeta.signupNumber.phoneNumberId;
    fakeMeta.signupNumber = { ...fakeMeta.signupNumber, phoneNumberId: "777" };
    fakeMeta.signupRefusals.register = {
      status: 400,
      body: { error: { message: "Meta says no", code: 100 } },
    };

    expect(await organization.connectWhatsapp(adminCaller, completion())).toMatchObject({
      reason: "metaRefused",
    });

    expect((await storedConnection())?.phoneNumberId).toBe(first);
    expect(await connection()).toMatchObject({ state: "connected" });
  });

  it("warns of a restriction of another kind on the account it moves to, though the one it left had it", async () => {
    const restricted: ChannelEvent = {
      kind: "otherRestrictions",
      restrictions: [{ type: "RESTRICTED_CUSTOMER_INITIATED_MESSAGING", until: null }],
      at: Date.now(),
    };
    expectOk(await organization.connectWhatsapp(adminCaller, completion()));
    await organization.deliverChannelEvents([restricted]);
    fakeMeta.signupNumber = {
      ...fakeMeta.signupNumber,
      phoneNumberId: "777",
      businessAccountId: "888",
    };
    expectOk(await organization.connectWhatsapp(adminCaller, completion()));

    await organization.deliverChannelEvents([{ ...restricted, at: Date.now() + 1000 }]);

    const listed = expectOk(await organization.listNotifications(adminCaller));
    // Meta's warnings only: connecting also tells the admins what the assistant misses (#598).
    expect(
      listed.notifications.map((one) => one.kind).filter((kind) => kind !== "assistantSetup"),
    ).toEqual(["numberOtherRestricted", "numberOtherRestricted"]);
  });

  it("refuses while the channel misses a signup setting, and logs it", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    delete fakeMeta.signupSettings.WHATSAPP_SIGNUP_CONFIG_ID;

    expect(expectOk(await organization.whatsappSettings(adminCaller)).signup).toBeNull();
    expect(warn).toHaveBeenCalledWith(expect.objectContaining({ setting: "signupNotConfigured" }));
    expect(await organization.connectWhatsapp(adminCaller, completion())).toEqual({
      ok: false,
      reason: "signupNotConfigured",
    });
    expect(fakeMeta.requests).toEqual([]);
  });

  it("refuses an input the popup could not have sent, and connects nothing", async () => {
    expect(
      await organization.connectWhatsapp(adminCaller, { ...completion(), phoneNumberId: "../me" }),
    ).toEqual({ ok: false, reason: "invalidInput" });
    expect(await connection()).toBeNull();
    expect(fakeChannel.holdsConnection(organizationId)).toBe(false);
  });

  it("keeps the number the channel connected when its answer is lost on the way back", async () => {
    const finish = fakeChannel.finishSignup.bind(fakeChannel);
    vi.spyOn(fakeChannel, "finishSignup").mockImplementationOnce(async (...args) => {
      await finish(...args);
      throw new Error("Network connection lost.");
    });

    expect(await organization.connectWhatsapp(adminCaller, completion())).toEqual({ ok: true });

    expect(await connection()).toMatchObject({ state: "connected" });
  });

  it("does not take the number's earlier connection for the one a lost answer made", async () => {
    expectOk(await organization.connectWhatsapp(adminCaller, completion()));
    vi.spyOn(fakeChannel, "finishSignup").mockRejectedValueOnce(
      new Error("Network connection lost."),
    );

    await inObject(organization, (instance) =>
      expect(instance.connectWhatsapp(adminCaller, completion())).rejects.toThrow(
        "Network connection lost.",
      ),
    );
  });

  it("refuses as invalid a finish the channel finds malformed", async () => {
    vi.spyOn(fakeChannel, "finishSignup").mockResolvedValueOnce({
      ok: false,
      reason: "invalidFinish",
    });

    expect(await organization.connectWhatsapp(adminCaller, completion())).toEqual({
      ok: false,
      reason: "invalidInput",
    });
    expect(await connection()).toBeNull();
  });

  it("is audited without its token", async () => {
    expectOk(await organization.connectWhatsapp(adminCaller, completion()));

    const entries = await inStorage(organization, (database) =>
      database
        .select({ userId: auditLog.userId, action: auditLog.action, after: auditLog.after })
        .from(auditLog)
        .where(eq(auditLog.entityType, "whatsappConnection"))
        .all(),
    );
    expect(entries).toEqual([
      {
        userId: adminCaller.userId,
        action: "create",
        after: {
          phoneNumberId: fakeMeta.signupNumber.phoneNumberId,
          businessAccountId: fakeMeta.signupNumber.businessAccountId,
          state: "connected",
        },
      },
    ]);
  });
});

describe("who may use the connection", () => {
  it.each<[string, Role[]]>([
    ["receptionist", ["receptionist"]],
    ["practitioner", ["practitioner"]],
  ])("refuses a %s to connect, disconnect or read it", async (_name, roles) => {
    const member = await addMember(organization, roles);

    expect(await organization.connectWhatsapp(member, completion())).toEqual({
      ok: false,
      reason: "forbidden",
    });
    expect(await organization.disconnectWhatsapp(member)).toEqual({
      ok: false,
      reason: "forbidden",
    });
    expect(await organization.whatsappSettings(member)).toEqual({
      ok: false,
      reason: "forbidden",
    });
    expect(fakeMeta.requests).toEqual([]);
  });

  it.each([
    ["deactivated", "unauthenticated"],
    ["mustChangePassword", "mustChangePassword"],
  ] as const)("refuses an admin who is %s", async (state, refusal) => {
    const admin = await addRefusedAdmin(organization, state);

    expectOk(await organization.connectWhatsapp(adminCaller, completion()));

    expect(await organization.connectWhatsapp(admin, completion())).toEqual({
      ok: false,
      reason: refusal,
    });
    expect(await organization.disconnectWhatsapp(admin)).toEqual({ ok: false, reason: refusal });
    expect(await connection()).toMatchObject({ state: "connected" });
  });

  it("refuses a caller who is not a member", async () => {
    const stranger = { userId: "user-unknown" };

    expect(await organization.connectWhatsapp(stranger, completion())).toEqual({
      ok: false,
      reason: "unauthenticated",
    });
    expect(await organization.disconnectWhatsapp(stranger)).toEqual({
      ok: false,
      reason: "unauthenticated",
    });
    expect(fakeMeta.requests).toEqual([]);
  });
});

describe("a connection Meta no longer accepts", () => {
  beforeEach(async () => {
    expectOk(await organization.connectWhatsapp(adminCaller, completion()));
  });

  it("shows as failed with Meta's reason once the channel says Meta refused its token, and calls the channel no more", async () => {
    fakeMeta.answerNextWith(401, {
      error: { message: "Error validating access token: the user has revoked access", code: 190 },
    });
    expect(await callMeta()).toMatchObject({ reason: "metaRefused" });

    await deliverRefusedTokens();

    const settings = expectOk(await organization.whatsappSettings(adminCaller));
    expect(settings.connection).toMatchObject({
      state: "failed",
      failureReason: "Error validating access token: the user has revoked access",
    });
    expect(settings.templateMissing).toBe("connectionFailed");
    const created = vi.spyOn(fakeChannel, "createTemplate");
    expect(await callMeta()).toEqual({ ok: false, reason: "connectionFailed" });
    expect(created).not.toHaveBeenCalled();
  });

  it("follows the channel when it answers that the connection failed before the event came", async () => {
    vi.spyOn(fakeChannel, "templateNames").mockResolvedValueOnce({
      ok: false,
      reason: "connectionFailed",
    });

    expect(await callMeta()).toEqual({ ok: false, reason: "connectionFailed" });

    expect(await connection()).toMatchObject({ state: "failed" });
  });

  it("keeps a connection made while the channel answered for the one before", async () => {
    let answer: (refusal: NotConnected) => void = () => {};
    const answered = new Promise<NotConnected>((resolve) => {
      answer = resolve;
    });
    vi.spyOn(fakeChannel, "templateNames").mockReturnValueOnce(answered);
    // The connection asked for, named apart from the one the signup below makes.
    await inStorage(organization, (database) =>
      database.update(whatsappConnection).set({ connectedAt: 1 }).run(),
    );

    await inObject(organization, async (instance) => {
      const asked = instance.editTemplate(adminCaller, confirmation);
      expectOk(await instance.connectWhatsapp(adminCaller, completion()));
      answer({ ok: false, reason: "connectionFailed" });
      expect(await asked).toEqual({ ok: false, reason: "connectionFailed" });
    });

    expect(await connection()).toMatchObject({ state: "connected" });
  });

  it("keeps Meta's words from a refusal that comes after the channel answered the connection failed", async () => {
    vi.spyOn(fakeChannel, "templateNames").mockResolvedValueOnce({
      ok: false,
      reason: "connectionFailed",
    });
    await callMeta();
    const stored = await storedConnection();

    expectOk(
      await organization.deliverChannelEvents([
        {
          kind: "tokenRefused",
          phoneNumberId: fakeMeta.signupNumber.phoneNumberId,
          connectedAt: stored?.connectedAt ?? 0,
          code: 190,
          message: "Token expired",
        },
      ]),
    );

    expect(await connection()).toMatchObject({ state: "failed", failureReason: "Token expired" });
  });

  it("stays connected when Meta refuses for another reason", async () => {
    fakeMeta.answerNextWith(400, { error: { message: "Recipient not allowed", code: 131030 } });

    await callMeta();
    await deliverRefusedTokens();

    expect(await connection()).toMatchObject({ state: "connected" });
  });

  it("is not failed by a refusal of a connection it replaced", async () => {
    const stored = await storedConnection();

    expectOk(
      await organization.deliverChannelEvents([
        {
          kind: "tokenRefused",
          phoneNumberId: fakeMeta.signupNumber.phoneNumberId,
          connectedAt: (stored?.connectedAt ?? 0) - 1,
          code: 190,
          message: "Token expired",
        },
      ]),
    );

    expect(await connection()).toMatchObject({ state: "connected" });
  });
});

describe("disconnecting the number", () => {
  beforeEach(async () => {
    expectOk(await organization.connectWhatsapp(adminCaller, completion()));
  });

  it("has the channel forget it, and stops sending", async () => {
    expect(await organization.disconnectWhatsapp(adminCaller)).toEqual({ ok: true });

    const settings = expectOk(await organization.whatsappSettings(adminCaller));
    expect(settings.connection).toMatchObject({ state: "disconnected" });
    expect(settings.templateMissing).toBe("notConnected");
    expect(fakeChannel.holdsConnection(organizationId)).toBe(false);
    const created = vi.spyOn(fakeChannel, "createTemplate");
    expect(await callMeta()).toEqual({ ok: false, reason: "notConnected" });
    expect(created).not.toHaveBeenCalled();
  });

  it("follows the channel when it forgot the connection", async () => {
    fakeMeta.answerWith(200, { id: "594425479261596", status: "PENDING", category: "UTILITY" });
    expectOk(await callMeta());
    await fakeChannel.disconnect(organizationId);

    expect(await organization.refreshWhatsappTemplates(adminCaller)).toEqual({
      ok: false,
      reason: "notConnected",
    });

    expect(await connection()).toMatchObject({ state: "disconnected" });
  });

  it("refuses when no number is connected", async () => {
    expectOk(await organization.disconnectWhatsapp(adminCaller));

    expect(await organization.disconnectWhatsapp(adminCaller)).toEqual({
      ok: false,
      reason: "notConnected",
    });
  });

  it("connects the same number again", async () => {
    expectOk(await organization.disconnectWhatsapp(adminCaller));

    expect(await organization.connectWhatsapp(adminCaller, completion())).toEqual({ ok: true });

    expect(await connection()).toMatchObject({ state: "connected" });
  });
});

describe("one change at a time", () => {
  beforeEach(async () => {
    expectOk(await organization.connectWhatsapp(adminCaller, completion()));
  });

  it("refuses a second change while one is still waiting on the channel", async () => {
    const release = fakeMeta.holdNext();
    const first = organization.connectWhatsapp(adminCaller, completion());
    await fakeMeta.received(organization, fakeMeta.requests.length + 1);

    expect(await organization.disconnectWhatsapp(adminCaller)).toEqual({
      ok: false,
      reason: "alreadyChanging",
    });
    expect(await organization.connectWhatsapp(adminCaller, completion())).toEqual({
      ok: false,
      reason: "alreadyChanging",
    });
    release();
    expect(await first).toEqual({ ok: true });
  });

  it("sends nothing while a signup waits on the channel, which may hold the next number already", async () => {
    const release = fakeMeta.holdNext();
    const first = organization.connectWhatsapp(adminCaller, completion());
    await fakeMeta.received(organization, fakeMeta.requests.length + 1);
    const created = vi.spyOn(fakeChannel, "createTemplate");

    expect(await callMeta()).toEqual({ ok: false, reason: "notConnected" });

    expect(created).not.toHaveBeenCalled();
    release();
    expect(await first).toEqual({ ok: true });
  });
});

describe("the number leaving the channel (ADR-0020 § Connecting and disconnecting)", () => {
  const second = 1000;

  beforeEach(async () => {
    expectOk(await organization.connectWhatsapp(adminCaller, completion()));
    // Only a number shared with the WhatsApp Business app leaves the platform on its own.
    await inStorage(organization, (database) =>
      database.update(whatsappConnection).set({ mode: "coexistence" }).run(),
    );
  });

  async function deliver(...events: ChannelEvent[]) {
    expectOk(await organization.deliverChannelEvents(events));
  }

  /** The admin's notifications of Meta's warnings: connecting also tells what the assistant misses (#598). */
  async function notifications() {
    return expectOk(await organization.listNotifications(adminCaller)).notifications.filter(
      (one) => one.kind !== "assistantSetup",
    );
  }

  it("disconnects the number Meta removed, tells the admins why, and sends nothing", async () => {
    await deliver({
      kind: "partnerRemoved",
      reason: "PRIMARY_INACTIVITY",
      initiatedBy: "SYSTEM",
      at: 10 * second,
    });

    expect(await connection()).toMatchObject({
      state: "disconnected",
      failureReason: "PRIMARY_INACTIVITY",
    });
    expect(await notifications()).toEqual([
      expect.objectContaining({ kind: "numberLeft", detail: "PRIMARY_INACTIVITY" }),
    ]);
    const created = vi.spyOn(fakeChannel, "createTemplate");
    expect(await callMeta()).toEqual({ ok: false, reason: "notConnected" });
    expect(created).not.toHaveBeenCalled();
  });

  it("disconnects a failed connection too, and tells the admins once", async () => {
    fakeMeta.answerNextWith(401, { error: { message: "Token expired", code: 190 } });
    await callMeta();
    await deliverRefusedTokens();

    await deliver(
      { kind: "partnerRemoved", reason: null, initiatedBy: "USER", at: 10 * second },
      { kind: "partnerRemoved", reason: null, initiatedBy: "USER", at: 10 * second },
    );

    expect(await connection()).toMatchObject({
      state: "disconnected",
      failureReason: "PARTNER_REMOVED",
    });
    expect((await notifications()).map((row) => row.kind)).toEqual(["numberLeft"]);
    expectOk(await organization.disconnectWhatsapp(adminCaller));
    expect(fakeChannel.holdsConnection(organizationId)).toBe(false);
  });

  it("connects again a number that came back to the platform", async () => {
    await deliver(
      { kind: "accountOffboarded", at: 10 * second },
      { kind: "accountReconnected", at: 20 * second },
    );

    expect(await connection()).toMatchObject({ state: "connected", failureReason: null });
  });

  it("does not take back a number the practice removed when an offboarding ends", async () => {
    await deliver(
      { kind: "accountOffboarded", at: 10 * second },
      {
        kind: "partnerRemoved",
        reason: "ACCOUNT_DISCONNECTED",
        initiatedBy: "USER",
        at: 20 * second,
      },
      { kind: "accountReconnected", at: 30 * second },
    );

    expect(await connection()).toMatchObject({
      state: "disconnected",
      failureReason: "ACCOUNT_DISCONNECTED",
    });
  });

  it("drops a repeated offboarding older than the reconnection applied, and applies a tie", async () => {
    await deliver(
      { kind: "accountOffboarded", at: 10 * second },
      { kind: "accountReconnected", at: 20 * second },
    );
    await deliver({ kind: "accountOffboarded", at: 10 * second });

    expect(await connection()).toMatchObject({ state: "connected" });

    await deliver({ kind: "accountOffboarded", at: 20 * second });

    expect(await connection()).toMatchObject({ state: "disconnected" });
  });

  it("keeps the removal when an offboarding and a reconnection come after it, as the channel does", async () => {
    await deliver(
      { kind: "partnerRemoved", reason: null, initiatedBy: "USER", at: 10 * second },
      { kind: "accountOffboarded", at: 20 * second },
      { kind: "accountReconnected", at: 30 * second },
    );

    expect(await connection()).toMatchObject({
      state: "disconnected",
      failureReason: "PARTNER_REMOVED",
    });
    expect((await notifications()).map((row) => row.kind)).toEqual(["numberLeft"]);
  });

  it("leaves a refused token failed when an offboarding comes", async () => {
    fakeMeta.answerNextWith(401, { error: { message: "Token expired", code: 190 } });
    await callMeta();
    await deliverRefusedTokens();

    await deliver({ kind: "accountOffboarded", at: 10 * second });

    expect(await connection()).toMatchObject({ state: "failed", failureReason: "Token expired" });
    expect(await notifications()).toEqual([]);
  });

  it("connects again a number a send found offboarded before the offboarding came", async () => {
    vi.spyOn(fakeChannel, "templateNames").mockResolvedValueOnce({
      ok: false,
      reason: "connectionFailed",
    });
    await callMeta();

    await deliver({ kind: "accountReconnected", at: 20 * second });
    await deliver({ kind: "accountOffboarded", at: 10 * second });

    expect(await connection()).toMatchObject({ state: "connected", failureReason: null });
  });

  it("keeps an admin's disconnection when Meta removes the number after it", async () => {
    expectOk(await organization.disconnectWhatsapp(adminCaller));

    await deliver({ kind: "partnerRemoved", reason: null, initiatedBy: "USER", at: 10 * second });

    expect(await connection()).toMatchObject({ state: "disconnected", failureReason: null });
    expect(await notifications()).toEqual([]);
  });

  it("leaves a Cloud API number connected when an offboarding comes, as the channel does", async () => {
    await inStorage(organization, (database) =>
      database.update(whatsappConnection).set({ mode: "cloudApi" }).run(),
    );

    await deliver({ kind: "accountOffboarded", at: 10 * second });

    expect(await connection()).toMatchObject({ state: "connected", failureReason: null });
    expect(await notifications()).toEqual([]);
  });

  it("applies an older offboarding after a reconnection that changed nothing", async () => {
    await deliver({ kind: "accountReconnected", at: 20 * second });
    await deliver({ kind: "accountOffboarded", at: 10 * second });

    expect(await connection()).toMatchObject({
      state: "disconnected",
      failureReason: "ACCOUNT_OFFBOARDED",
    });
  });

  it("tells the admins once of a removal Meta names again with its reason", async () => {
    await deliver(
      { kind: "partnerRemoved", reason: null, initiatedBy: "USER", at: 10 * second },
      {
        kind: "partnerRemoved",
        reason: "ACCOUNT_DISCONNECTED",
        initiatedBy: "USER",
        at: 10 * second,
      },
    );

    expect(await connection()).toMatchObject({ failureReason: "ACCOUNT_DISCONNECTED" });
    expect((await notifications()).map((row) => row.kind)).toEqual(["numberLeft"]);
  });

  it("tells the admins again when an offboarded number is removed", async () => {
    await deliver(
      { kind: "accountOffboarded", at: 10 * second },
      { kind: "partnerRemoved", reason: null, initiatedBy: "USER", at: 20 * second },
    );

    expect((await notifications()).map((row) => row.detail)).toEqual(
      expect.arrayContaining(["ACCOUNT_OFFBOARDED", "PARTNER_REMOVED"]),
    );
  });

  it("keeps a number that came back while a call answered for when it had left", async () => {
    let answer: (refusal: NotConnected) => void = () => {};
    vi.spyOn(fakeChannel, "templateNames").mockReturnValueOnce(
      new Promise<NotConnected>((resolve) => {
        answer = resolve;
      }),
    );

    await inObject(organization, async (instance) => {
      const asked = instance.editTemplate(adminCaller, confirmation);
      expectOk(
        await instance.deliverChannelEvents([
          { kind: "accountOffboarded", at: 10 * second },
          { kind: "accountReconnected", at: 20 * second },
        ]),
      );
      answer({ ok: false, reason: "connectionFailed" });
      expect(await asked).toEqual({ ok: false, reason: "connectionFailed" });
    });

    expect(await connection()).toMatchObject({ state: "connected" });
  });

  it("keeps a number that left and came back within one second while a call was out", async () => {
    await deliver(
      { kind: "accountOffboarded", at: 10 * second },
      { kind: "accountReconnected", at: 10 * second },
    );
    let answer: (refusal: NotConnected) => void = () => {};
    vi.spyOn(fakeChannel, "templateNames").mockReturnValueOnce(
      new Promise<NotConnected>((resolve) => {
        answer = resolve;
      }),
    );

    await inObject(organization, async (instance) => {
      const asked = instance.editTemplate(adminCaller, confirmation);
      expectOk(
        await instance.deliverChannelEvents([
          { kind: "accountOffboarded", at: 10 * second },
          { kind: "accountReconnected", at: 10 * second },
        ]),
      );
      answer({ ok: false, reason: "connectionFailed" });
      expect(await asked).toEqual({ ok: false, reason: "connectionFailed" });
    });

    expect(await connection()).toMatchObject({ state: "connected" });
  });

  it("takes Meta's reason for a removal that comes after a repeat of it", async () => {
    await deliver(
      { kind: "partnerRemoved", reason: null, initiatedBy: "USER", at: 10 * second },
      { kind: "partnerRemoved", reason: null, initiatedBy: "USER", at: 30 * second },
      {
        kind: "partnerRemoved",
        reason: "ACCOUNT_DISCONNECTED",
        initiatedBy: "USER",
        at: 20 * second,
      },
    );

    expect(await connection()).toMatchObject({ failureReason: "ACCOUNT_DISCONNECTED" });
  });

  it("forgets why it left once an admin disconnects it", async () => {
    await deliver({ kind: "accountOffboarded", at: 10 * second });
    expectOk(await organization.disconnectWhatsapp(adminCaller));

    await deliver({ kind: "accountReconnected", at: 20 * second });

    expect(await connection()).toMatchObject({ state: "disconnected", failureReason: null });
  });
});
