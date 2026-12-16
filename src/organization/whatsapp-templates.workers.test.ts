import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { z } from "zod";

import {
  addMember,
  addRefusedAdmin,
  adminCaller,
  auditEntriesFor,
  connectAnotherAccount,
  expectOk,
  fakeChannel,
  fakeMeta,
  inStorage,
  metaAccessToken,
  metaBusinessAccountId,
  setUpTestOrganization,
} from "#/organization/organization.test-support.ts";
import type { OrganizationStub } from "#/organization/organization.test-support.ts";
import migrations from "#/organization/migrations/migrations.js";
import { whatsappConnection } from "#/organization/whatsapp-number-schema.ts";
import { whatsappTemplate } from "#/organization/whatsapp-schema.ts";

// The object reaches Meta only through underthing's channel, faked over the
// fake Meta: each test reads the requests it received.
vi.mock(import("#/organization/whatsapp-channel.ts"), () => ({
  channelFor: () => fakeChannel,
}));

const body =
  "Hola {{paciente}}, te escribimos de {{organizacion}}: tu turno con {{profesional}} es el {{fecha}} a las {{hora}}.";

/** An edit of the event template `turno_movido` with `body`, which has no name or timing. */
const confirmation = { templateId: "turno_movido", body, settings: null } as const;

let organization: OrganizationStub;

/** Migration 0054's backfill of each stored version's account: its `UPDATE`s. */
const accountBackfill = z
  .string()
  .parse(migrations.migrations.m0054)
  .split("--> statement-breakpoint")
  .filter((statement) => /^\s*UPDATE/i.test(statement));

/** Meta's answer to a template it accepted for review. */
function metaCreated(id: string, status = "PENDING") {
  return { id, status, category: "UTILITY" };
}

/** The templates the object created at Meta: its `POST`s, by the name each asked for. */
function createdAtMeta() {
  return fakeMeta
    .sentBodies("/message_templates", z.object({ name: z.string() }))
    .map((body) => body.name);
}

/** The versions the settings list for template `templateId`, newest first. */
async function versionsOf(templateId: string) {
  const listed = expectOk(await organization.whatsappSettings(adminCaller));
  return listed.templates.find((template) => template.id === templateId)!.versions;
}

/** A template status event, as the webhook hands it over. */
function statusEvent(metaId: string, status: string, reason: string | null = null) {
  return {
    messages: [],
    statuses: [],
    templateStatuses: [{ metaId, status, reason }],
    templateCategories: [],
    numberEvents: [],
  } as Parameters<OrganizationStub["storeWhatsappEvents"]>[0];
}

beforeEach(async () => {
  vi.restoreAllMocks();
  fakeMeta.reset();
  ({ organization } = await setUpTestOrganization());
});

describe("submitting an event template's text", () => {
  it("creates it at Meta as a utility template in `es_AR`, with named variables, their examples and its buttons", async () => {
    fakeMeta.answerWith(200, metaCreated("594425479261596"));

    expectOk(await organization.editTemplate(adminCaller, confirmation));

    expect(fakeMeta.requests.filter((request) => request.method === "POST")).toEqual([
      {
        method: "POST",
        url: `https://graph.facebook.com/v26.0/${metaBusinessAccountId}/message_templates`,
        authorization: `Bearer ${metaAccessToken}`,
        body: {
          name: "turno_movido_v1",
          language: "es_AR",
          category: "UTILITY",
          parameter_format: "NAMED",
          components: [
            {
              type: "BODY",
              text: body,
              example: {
                body_text_named_params: [
                  { param_name: "paciente", example: "Lucía" },
                  { param_name: "organizacion", example: "Consultorios Prueba" },
                  { param_name: "profesional", example: "la Dra. Sofía Méndez" },
                  { param_name: "fecha", example: "jueves 12 de noviembre" },
                  { param_name: "hora", example: "10:30" },
                ],
              },
            },
            {
              type: "BUTTONS",
              buttons: [
                { type: "QUICK_REPLY", text: "Sí, voy" },
                { type: "QUICK_REPLY", text: "Necesito cambiarlo" },
              ],
            },
          ],
        },
      },
    ]);
  });

  it("gives the reopen template its one button, and an event template that asks nothing none", async () => {
    fakeMeta.answerNextWith(200, metaCreated("111"));
    fakeMeta.answerNextWith(200, metaCreated("222"));

    expectOk(
      await organization.editTemplate(adminCaller, {
        templateId: "reabrir_conversacion",
        body: "Hola {{paciente}}, te escribimos de {{organizacion}}. Respondé este mensaje para verla.",
        settings: null,
      }),
    );
    expectOk(
      await organization.editTemplate(adminCaller, {
        templateId: "solicitud_no_confirmada",
        body,
        settings: null,
      }),
    );

    expect(
      fakeMeta
        .sentBodies("/message_templates", z.object({ components: z.array(z.unknown()) }))
        .map((body) => body.components.slice(1)),
    ).toEqual([
      [{ type: "BUTTONS", buttons: [{ type: "QUICK_REPLY", text: "Ver respuesta" }] }],
      [],
    ]);
  });

  it("stores it as pending with Meta's id, and each new version under its own name", async () => {
    fakeMeta.answerNextWith(200, metaCreated("111"));
    fakeMeta.answerNextWith(200, metaCreated("222"));

    expectOk(await organization.editTemplate(adminCaller, confirmation));
    expectOk(
      await organization.editTemplate(adminCaller, {
        ...confirmation,
        body: `${body}. Gracias.`,
      }),
    );

    expect(createdAtMeta()).toEqual(["turno_movido_v1", "turno_movido_v2"]);
    expect(await versionsOf("turno_movido")).toMatchObject([
      { version: 2, metaId: "222", status: "pending", body: `${body}. Gracias.` },
      { version: 1, metaId: "111", status: "pending", body, rejectionReason: null },
    ]);
  });

  it("submits past a version Meta already has, though nothing here stored it", async () => {
    // A submission whose answer was lost, or another Worker on the same account.
    fakeMeta.templatesAtMeta = [
      "turno_movido_v1",
      "turno_movido_v3",
      "turno_movido_extra_v9",
      "turno_no_disponible_v7",
    ];
    fakeMeta.answerWith(200, metaCreated("777"));

    expectOk(await organization.editTemplate(adminCaller, confirmation));

    expect(createdAtMeta()).toEqual(["turno_movido_v4"]);
    expect(await versionsOf("turno_movido")).toMatchObject([{ version: 4, metaId: "777" }]);
  });

  it("keeps the status Meta answers with when it decides at once", async () => {
    fakeMeta.answerWith(200, metaCreated("333", "APPROVED"));

    expectOk(await organization.editTemplate(adminCaller, confirmation));

    expect(await versionsOf("turno_movido")).toMatchObject([{ status: "approved" }]);
  });

  it("refuses a body that fails the rules check with what to fix, and submits nothing", async () => {
    const answer = await organization.editTemplate(adminCaller, {
      ...confirmation,
      body: "{{paciente}}, tu turno es el {{Fecha}}",
    });

    expect(answer).toEqual({
      ok: false,
      reason: "invalidTemplate",
      problems: [
        { kind: "startsWithVariable" },
        { kind: "endsWithVariable" },
        { kind: "uppercaseVariable", variable: "Fecha" },
      ],
    });
    expect(fakeMeta.requests).toEqual([]);
    expect(await versionsOf("turno_movido")).toEqual([]);
  });

  it("refuses a second submission of a template while Meta still answers the first", async () => {
    fakeMeta.answerWith(200, metaCreated("666"));
    const release = fakeMeta.holdNext();

    const first = organization.editTemplate(adminCaller, confirmation);
    await fakeMeta.received(organization, 1);
    const second = await organization.editTemplate(adminCaller, confirmation);
    release();

    expect(second).toEqual({ ok: false, reason: "alreadySubmitting" });
    expectOk(await first);
    expect(createdAtMeta()).toEqual(["turno_movido_v1"]);
    expect(await versionsOf("turno_movido")).toMatchObject([{ version: 1, metaId: "666" }]);
  });

  it("answers Meta's refusal with Meta's message, and stores nothing", async () => {
    fakeMeta.answerWith(400, {
      error: { message: "Invalid parameter", code: 100, error_subcode: 2388024 },
    });

    const answer = await organization.editTemplate(adminCaller, confirmation);

    expect(answer).toEqual({
      ok: false,
      reason: "metaRefused",
      metaError: { code: 100, message: "Invalid parameter" },
    });
    expect(await versionsOf("turno_movido")).toEqual([]);
  });

  it("is disabled, and says why, with no number connected", async () => {
    await inStorage(organization, (database) => database.delete(whatsappConnection).run());

    const answer = await organization.editTemplate(adminCaller, confirmation);
    const listed = expectOk(await organization.whatsappSettings(adminCaller));

    expect(answer).toEqual({ ok: false, reason: "notConnected" });
    expect(listed.templateMissing).toBe("notConnected");
    expect(fakeMeta.requests).toEqual([]);
  });

  it("records each submission in the audit log, with Meta's id and status", async () => {
    fakeMeta.answerWith(200, metaCreated("444"));

    expectOk(await organization.editTemplate(adminCaller, confirmation));
    const [submitted] = await versionsOf("turno_movido");

    expect(await auditEntriesFor(organization, submitted!.id)).toMatchObject([
      {
        action: "create",
        entityType: "whatsappTemplate",
        userId: adminCaller.userId,
        after: expect.objectContaining({
          templateId: "turno_movido",
          version: 1,
          metaId: "444",
          status: "pending",
        }),
      },
    ]);
  });

  it("is refused to anyone but a signed-in admin, as is the list", async () => {
    const callers = [
      await addMember(organization, ["receptionist"]),
      await addMember(organization, ["practitioner"]),
      { userId: "user-stranger" },
      await addRefusedAdmin(organization, "deactivated"),
      await addRefusedAdmin(organization, "mustChangePassword"),
    ];

    const answers = await Promise.all(
      callers.flatMap((caller) => [
        organization.editTemplate(caller, confirmation),
        organization.whatsappSettings(caller),
        organization.refreshWhatsappTemplates(caller),
      ]),
    );

    expect(answers.map((answer) => (answer.ok ? "done" : answer.reason))).toEqual([
      ...["forbidden", "forbidden", "forbidden"],
      ...["forbidden", "forbidden", "forbidden"],
      ...["unauthenticated", "unauthenticated", "unauthenticated"],
      ...["unauthenticated", "unauthenticated", "unauthenticated"],
      ...["mustChangePassword", "mustChangePassword", "mustChangePassword"],
    ]);
    expect(fakeMeta.requests).toEqual([]);
  });
});

describe("a template's status", () => {
  beforeEach(async () => {
    fakeMeta.answerWith(200, metaCreated("555"));
    expectOk(await organization.editTemplate(adminCaller, confirmation));
  });

  it("moves to approved on Meta's status event for its id", async () => {
    const stored = expectOk(await organization.storeWhatsappEvents(statusEvent("555", "approved")));

    expect(stored.templateStatuses).toEqual([{ metaId: "555", updated: true }]);
    expect(await versionsOf("turno_movido")).toMatchObject([
      { status: "approved", rejectionReason: null },
    ]);
  });

  it("moves to rejected with Meta's reason", async () => {
    await organization.storeWhatsappEvents(statusEvent("555", "rejected", "INVALID_FORMAT"));

    expect(await versionsOf("turno_movido")).toMatchObject([
      { status: "rejected", rejectionReason: "INVALID_FORMAT" },
    ]);
  });

  it("ignores an event for an id no template has", async () => {
    const stored = expectOk(await organization.storeWhatsappEvents(statusEvent("999", "approved")));

    expect(stored.templateStatuses).toEqual([{ metaId: "999", updated: false }]);
    expect(await versionsOf("turno_movido")).toMatchObject([{ status: "pending" }]);
  });

  it("is read again from Meta for every template on a refresh", async () => {
    fakeMeta.requests = [];
    fakeMeta.answerWith(200, {
      id: "555",
      status: "REJECTED",
      rejected_reason: "TAG_CONTENT_MISMATCH",
    });

    const refreshed = expectOk(await organization.refreshWhatsappTemplates(adminCaller));

    expect(refreshed.failures).toEqual([]);
    expect(fakeMeta.requests).toEqual([
      {
        method: "GET",
        url: "https://graph.facebook.com/v26.0/555?fields=status%2Crejected_reason",
        authorization: `Bearer ${metaAccessToken}`,
        body: null,
      },
    ]);
    expect(await versionsOf("turno_movido")).toMatchObject([
      { status: "rejected", rejectionReason: "TAG_CONTENT_MISMATCH" },
    ]);
  });

  it("keeps a status the webhook stored while a refresh was still reading Meta", async () => {
    fakeMeta.answerWith(200, { id: "555", status: "PENDING" });
    const release = fakeMeta.holdNext();

    const refresh = organization.refreshWhatsappTemplates(adminCaller);
    // The submission made two requests: the list of names, and the create.
    await fakeMeta.received(organization, 3);
    await organization.storeWhatsappEvents(statusEvent("555", "approved"));
    release();
    expectOk(await refresh);

    expect(await versionsOf("turno_movido")).toMatchObject([{ status: "approved" }]);
  });

  it("keeps a status the webhook changed and changed back while a refresh was reading Meta", async () => {
    fakeMeta.answerWith(200, { id: "555", status: "PAUSED" });
    const release = fakeMeta.holdNext();

    const refresh = organization.refreshWhatsappTemplates(adminCaller);
    await fakeMeta.received(organization, 3);
    await organization.storeWhatsappEvents(statusEvent("555", "approved"));
    await organization.storeWhatsappEvents(statusEvent("555", "pending"));
    release();
    expectOk(await refresh);

    expect(await versionsOf("turno_movido")).toMatchObject([{ status: "pending" }]);
  });

  it("keeps a template's status, and reports Meta's refusal, when a refresh cannot read it", async () => {
    fakeMeta.answerWith(400, { error: { message: "Unsupported get request", code: 100 } });

    const refreshed = expectOk(await organization.refreshWhatsappTemplates(adminCaller));

    expect(refreshed.failures).toEqual([{ code: 100, message: "Unsupported get request" }]);
    expect(await versionsOf("turno_movido")).toMatchObject([{ status: "pending" }]);
  });
});

describe("a template's versions", () => {
  /** Submits `count` versions of the confirmation, `1` up, Meta's ids `v1`, `v2`… */
  async function submitVersions(count: number) {
    for (let version = 1; version <= count; version += 1) {
      fakeMeta.answerNextWith(200, metaCreated(`v${version}`));
      expectOk(
        await organization.editTemplate(adminCaller, {
          ...confirmation,
          body: `${body} (${version})`,
        }),
      );
    }
  }

  it("keep what a refresh read before the channel lost the connection, which the admin is told", async () => {
    await submitVersions(2);
    const read = fakeChannel.readTemplate.bind(fakeChannel);
    vi.spyOn(fakeChannel, "readTemplate").mockImplementation((customerId, templateId) =>
      templateId === "v1"
        ? read(customerId, templateId)
        : Promise.resolve({ ok: false, reason: "connectionFailed" } as const),
    );
    fakeMeta.answerWith(200, { id: "v1", status: "APPROVED" });

    expect(await organization.refreshWhatsappTemplates(adminCaller)).toEqual({
      ok: false,
      reason: "connectionFailed",
    });

    expect(await versionsOf("turno_movido")).toMatchObject([
      { version: 2, status: "pending" },
      { version: 1, status: "approved" },
    ]);
  });

  it("are listed newest first, each with its body, its status and Meta's reason for a rejection", async () => {
    await submitVersions(3);
    await organization.storeWhatsappEvents(statusEvent("v1", "approved"));
    await organization.storeWhatsappEvents(statusEvent("v2", "rejected", "INVALID_FORMAT"));

    expect(await versionsOf("turno_movido")).toMatchObject([
      { version: 3, body: `${body} (3)`, status: "pending", rejectionReason: null },
      { version: 2, body: `${body} (2)`, status: "rejected", rejectionReason: "INVALID_FORMAT" },
      { version: 1, body: `${body} (1)`, status: "approved", rejectionReason: null },
    ]);
  });

  it("mark the latest approved utility one as the one in use, and only it", async () => {
    await submitVersions(4);
    await organization.storeWhatsappEvents(statusEvent("v1", "approved"));
    await organization.storeWhatsappEvents(statusEvent("v2", "approved"));
    await organization.storeWhatsappEvents(statusEvent("v3", "approved"));
    // Meta moved v3 to marketing, which no longer goes.
    await organization.storeWhatsappEvents({
      ...statusEvent("v3", "approved"),
      templateStatuses: [],
      templateCategories: [{ metaId: "v3", category: "MARKETING" }],
    });

    const versions = await versionsOf("turno_movido");

    expect(versions.map(({ version, inUse }) => ({ version, inUse }))).toEqual([
      { version: 4, inUse: false },
      { version: 3, inUse: false },
      { version: 2, inUse: true },
      { version: 1, inUse: false },
    ]);
  });

  it("have none in use while none is approved", async () => {
    await submitVersions(1);

    expect(await versionsOf("turno_movido")).toMatchObject([{ inUse: false }]);
  });
});

describe("moving the number to another Business account (#618)", () => {
  /** Submits the confirmation's text to the account connected now, and has Meta approve it there as `metaId`. */
  async function approvedOnCurrentAccount(metaId: string) {
    fakeMeta.answerNextWith(200, metaCreated(metaId, "APPROVED"));
    expect(await organization.editTemplate(adminCaller, confirmation)).toEqual({
      ok: true,
      submitted: true,
    });
  }

  it("stops using the versions the account it left approved, and lists them as that account's", async () => {
    await approvedOnCurrentAccount("on-old-account");

    await connectAnotherAccount(organization);

    expect(await versionsOf("turno_movido")).toMatchObject([
      { version: 1, status: "approved", inUse: false, otherAccount: true },
    ]);
  });

  it("submits the same text again, to the account it moved to, as the template's next version", async () => {
    await approvedOnCurrentAccount("on-old-account");
    const moved = await connectAnotherAccount(organization);

    await approvedOnCurrentAccount("on-new-account");

    expect(fakeMeta.requests.find((request) => request.method === "POST")?.url).toBe(
      `https://graph.facebook.com/v26.0/${moved}/message_templates`,
    );
    expect(createdAtMeta()).toEqual(["turno_movido_v2"]);
    expect(await versionsOf("turno_movido")).toMatchObject([
      { version: 2, body, inUse: true, otherAccount: false },
      { version: 1, body, inUse: false, otherAccount: true },
    ]);
  });

  it("refreshes only the versions on the account it moved to", async () => {
    await approvedOnCurrentAccount("on-old-account");
    await connectAnotherAccount(organization);
    fakeMeta.answerNextWith(200, metaCreated("on-new-account"));
    expectOk(await organization.editTemplate(adminCaller, confirmation));
    fakeMeta.requests = [];
    fakeMeta.answerWith(200, { id: "on-new-account", status: "APPROVED" });

    expect(await organization.refreshWhatsappTemplates(adminCaller)).toEqual({
      ok: true,
      failures: [],
    });

    expect(fakeMeta.requests.map((request) => new URL(request.url).pathname)).toEqual([
      "/v26.0/on-new-account",
    ]);
    expect(await versionsOf("turno_movido")).toMatchObject([
      { version: 2, status: "approved", inUse: true },
      { version: 1, status: "approved", inUse: false },
    ]);
  });

  it("stops using the versions stored before it recorded their account that were submitted before the move", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-01T12:00:00Z"));
    await connectAnotherAccount(organization);
    vi.setSystemTime(new Date("2026-12-02T12:00:00Z"));
    await approvedOnCurrentAccount("on-old-account");
    vi.setSystemTime(new Date("2026-12-16T19:20:00Z"));
    await connectAnotherAccount(organization);
    vi.setSystemTime(new Date("2026-12-16T20:00:00Z"));
    await approvedOnCurrentAccount("on-new-account");
    vi.useRealTimers();
    // As migration 0054 finds them: every version with no account.
    await inStorage(organization, (database) => {
      database.update(whatsappTemplate).set({ businessAccountId: null }).run();
      for (const statement of accountBackfill) {
        database.run(sql.raw(statement));
      }
    });

    expect(await versionsOf("turno_movido")).toMatchObject([
      { version: 2, inUse: true, otherAccount: false },
      { version: 1, inUse: false, otherAccount: true },
    ]);
  });

  it("refuses a submission a signup started during, which may have moved the channel to the next account already", async () => {
    const before = fakeMeta.requests.length;
    const releaseNames = fakeMeta.holdNext();
    const saving = organization.editTemplate(adminCaller, confirmation);
    await fakeMeta.received(organization, before + 1);
    const releaseSignup = fakeMeta.holdSignupStep("subscribe");
    const connecting = connectAnotherAccount(organization);
    await fakeMeta.received(organization, before + 6);

    releaseNames();

    expect(await saving).toEqual({ ok: false, reason: "notConnected" });
    releaseSignup();
    await connecting;
    expect(createdAtMeta()).toEqual([]);
    expect(await versionsOf("turno_movido")).toEqual([]);
  });

  it("stops using a version stored with no audited connection before it once an audited connection had another account", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-01T12:00:00Z"));
    // Submitted to the configured account, before signups were audited.
    await approvedOnCurrentAccount("before-signups");
    vi.setSystemTime(new Date("2026-12-01T12:00:00Z"));
    await connectAnotherAccount(organization);
    vi.setSystemTime(new Date("2026-12-16T19:20:00Z"));
    await connectAnotherAccount(organization);
    vi.useRealTimers();
    await inStorage(organization, (database) => {
      database.update(whatsappTemplate).set({ businessAccountId: null }).run();
      for (const statement of accountBackfill) {
        database.run(sql.raw(statement));
      }
    });

    expect(await versionsOf("turno_movido")).toMatchObject([
      { version: 1, inUse: false, otherAccount: true },
    ]);
  });

  it("keeps a version stored before any audited connection going, as the account's it is connected to", async () => {
    await approvedOnCurrentAccount("on-test-number");
    await inStorage(organization, (database) => {
      database.update(whatsappTemplate).set({ businessAccountId: null }).run();
      for (const statement of accountBackfill) {
        database.run(sql.raw(statement));
      }
    });

    expect(await versionsOf("turno_movido")).toMatchObject([
      { version: 1, inUse: true, otherAccount: false },
    ]);
  });
});
