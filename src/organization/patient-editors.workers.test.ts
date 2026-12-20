import { sql } from "drizzle-orm";
import { describe, expect, it } from "vite-plus/test";
import { z } from "zod";

import migrations from "#/organization/migrations/migrations.js";
import {
  addMember,
  addStaff,
  adminCaller,
  auditEntriesFor,
  expectOk,
  inStorage,
  setUpTestOrganization,
} from "#/organization/organization.test-support.ts";
import type { OrganizationStub } from "#/organization/organization.test-support.ts";
import { patientEditor } from "#/organization/schema.ts";

const juan = {
  firstName: "Juan",
  lastName: "Pérez",
  phone: { country: "AR", number: "3515551234" },
};

/** Migration 0056's backfill of each existing patient's first editor: its `INSERT`s. */
const editorBackfill = z
  .string()
  .parse(migrations.migrations.m0056)
  .split("--> statement-breakpoint")
  .filter((statement) => /^\s*INSERT/i.test(statement));

type Caller = { userId: string };

/** A fresh organization with two practitioners and a receptionist. */
async function room() {
  const { organization } = await setUpTestOrganization();
  const lucia = (await addStaff(organization, "Lucía Díaz")).caller;
  const marta = (await addStaff(organization, "Marta Sosa")).caller;
  const receptionist = (await addStaff(organization, "Rita Paz", ["receptionist"])).caller;
  return { organization, lucia, marta, receptionist };
}

async function editorsOf(organization: OrganizationStub, patientId: string) {
  const listed = expectOk(await organization.listPatientEditors(adminCaller, { patientId }));
  return listed.editors.map(({ name, active }) => ({ name, active }));
}

async function patientCount(organization: OrganizationStub) {
  return expectOk(await organization.listPatients(adminCaller, { includeInactive: true })).total;
}

describe("registering a patient", () => {
  it("puts the practitioner who registers them on their editors list", async () => {
    const { organization, lucia } = await room();

    const { patient } = expectOk(await organization.registerPatient(lucia, juan));

    expect(await editorsOf(organization, patient.id)).toEqual([
      { name: "Lucía Díaz", active: true },
    ]);
  });

  it("puts the practitioner an admin names on the list, and not the admin", async () => {
    const { organization, marta } = await room();

    const { patient } = expectOk(
      await organization.registerPatient(adminCaller, { ...juan, editorId: marta.userId }),
    );

    expect(await editorsOf(organization, patient.id)).toEqual([
      { name: "Marta Sosa", active: true },
    ]);
  });

  it("refuses an admin's registration that names no editor, registering nobody", async () => {
    const { organization } = await room();

    expect(await organization.registerPatient(adminCaller, juan)).toEqual({
      ok: false,
      reason: "invalidInput",
    });
    expect(await patientCount(organization)).toBe(0);
  });

  it("refuses an admin's registration naming a member who is not an active practitioner, registering nobody", async () => {
    const { organization, receptionist, marta } = await room();
    await organization.setMemberActive(adminCaller, { memberId: marta.userId, active: false });

    for (const named of [receptionist, marta, adminCaller]) {
      expect(
        await organization.registerPatient(adminCaller, { ...juan, editorId: named.userId }),
      ).toEqual({ ok: false, reason: "invalidEditor" });
    }
    expect(await patientCount(organization)).toBe(0);
  });

  it("audits the first editor, as who registered the patient", async () => {
    const { organization, marta } = await room();

    const { patient } = expectOk(
      await organization.registerPatient(adminCaller, { ...juan, editorId: marta.userId }),
    );

    expect((await auditEntriesFor(organization, patient.id)).at(-1)).toEqual({
      action: "addEditor",
      entityType: "patient",
      userId: adminCaller.userId,
      patientId: patient.id,
      before: null,
      after: { editorId: marta.userId },
    });
  });
});

describe("the patient's history", () => {
  it("names the editor an entry added or removed, by their member name", async () => {
    const { organization, lucia, marta } = await room();
    const { patient } = expectOk(await organization.registerPatient(lucia, juan));
    expectOk(
      await organization.addPatientEditor(lucia, { patientId: patient.id, editorId: marta.userId }),
    );
    expectOk(
      await organization.removePatientEditor(adminCaller, {
        patientId: patient.id,
        editorId: marta.userId,
      }),
    );

    const history = expectOk(
      await organization.getPatientHistory(adminCaller, { patientId: patient.id }),
    );

    expect(history.entries.slice(0, 2)).toMatchObject([
      { action: "removeEditor", before: { editorId: marta.userId } },
      { action: "addEditor", after: { editorId: marta.userId } },
    ]);
    expect(history.names[marta.userId]).toBe("Marta Sosa");
  });
});

describe("adding an editor", () => {
  it("lets an editor add another active practitioner, audited", async () => {
    const { organization, lucia, marta } = await room();
    const { patient } = expectOk(await organization.registerPatient(lucia, juan));

    const added = await organization.addPatientEditor(lucia, {
      patientId: patient.id,
      editorId: marta.userId,
    });

    expect(added).toEqual({ ok: true });
    expect(await editorsOf(organization, patient.id)).toEqual([
      { name: "Lucía Díaz", active: true },
      { name: "Marta Sosa", active: true },
    ]);
    expect((await auditEntriesFor(organization, patient.id)).at(-1)).toEqual({
      action: "addEditor",
      entityType: "patient",
      userId: lucia.userId,
      patientId: patient.id,
      before: null,
      after: { editorId: marta.userId },
    });
  });

  it("lets an admin add one", async () => {
    const { organization, lucia, marta } = await room();
    const { patient } = expectOk(await organization.registerPatient(lucia, juan));

    expectOk(
      await organization.addPatientEditor(adminCaller, {
        patientId: patient.id,
        editorId: marta.userId,
      }),
    );

    expect(await editorsOf(organization, patient.id)).toHaveLength(2);
  });

  it("refuses a practitioner who is not an editor, themselves included, changing nothing", async () => {
    const { organization, lucia, marta } = await room();
    const { patient } = expectOk(await organization.registerPatient(lucia, juan));
    const entries = (await auditEntriesFor(organization, patient.id)).length;

    expect(
      await organization.addPatientEditor(marta, { patientId: patient.id, editorId: marta.userId }),
    ).toEqual({ ok: false, reason: "forbidden" });
    expect(await editorsOf(organization, patient.id)).toEqual([
      { name: "Lucía Díaz", active: true },
    ]);
    expect(await auditEntriesFor(organization, patient.id)).toHaveLength(entries);
  });

  it("refuses a receptionist, who sees the patient in full, changing nothing", async () => {
    const { organization, lucia, marta, receptionist } = await room();
    const { patient } = expectOk(await organization.registerPatient(lucia, juan));
    const entries = (await auditEntriesFor(organization, patient.id)).length;

    expect(
      await organization.addPatientEditor(receptionist, {
        patientId: patient.id,
        editorId: marta.userId,
      }),
    ).toEqual({ ok: false, reason: "forbidden" });
    expect(await editorsOf(organization, patient.id)).toEqual([
      { name: "Lucía Díaz", active: true },
    ]);
    expect(await auditEntriesFor(organization, patient.id)).toHaveLength(entries);
  });

  it("refuses to add a member who is not an active practitioner, a receptionist or a deactivated practitioner, changing nothing", async () => {
    const { organization, lucia, marta, receptionist } = await room();
    const { patient } = expectOk(await organization.registerPatient(lucia, juan));
    await organization.setMemberActive(adminCaller, { memberId: marta.userId, active: false });
    const entries = (await auditEntriesFor(organization, patient.id)).length;

    for (const member of [receptionist, marta]) {
      expect(
        await organization.addPatientEditor(lucia, {
          patientId: patient.id,
          editorId: member.userId,
        }),
      ).toEqual({ ok: false, reason: "invalidEditor" });
    }
    expect(await editorsOf(organization, patient.id)).toEqual([
      { name: "Lucía Díaz", active: true },
    ]);
    expect(await auditEntriesFor(organization, patient.id)).toHaveLength(entries);
  });

  it("keeps an editor added again once, with no second entry", async () => {
    const { organization, lucia } = await room();
    const { patient } = expectOk(await organization.registerPatient(lucia, juan));
    const entries = (await auditEntriesFor(organization, patient.id)).length;

    expectOk(
      await organization.addPatientEditor(lucia, { patientId: patient.id, editorId: lucia.userId }),
    );

    expect(await editorsOf(organization, patient.id)).toHaveLength(1);
    expect(await auditEntriesFor(organization, patient.id)).toHaveLength(entries);
  });
});

describe("removing an editor", () => {
  it("lets an admin remove one, audited", async () => {
    const { organization, lucia, marta } = await room();
    const { patient } = expectOk(await organization.registerPatient(lucia, juan));
    expectOk(
      await organization.addPatientEditor(lucia, { patientId: patient.id, editorId: marta.userId }),
    );

    expect(
      await organization.removePatientEditor(adminCaller, {
        patientId: patient.id,
        editorId: lucia.userId,
      }),
    ).toEqual({ ok: true });

    expect(await editorsOf(organization, patient.id)).toEqual([
      { name: "Marta Sosa", active: true },
    ]);
    expect((await auditEntriesFor(organization, patient.id)).at(-1)).toEqual({
      action: "removeEditor",
      entityType: "patient",
      userId: adminCaller.userId,
      patientId: patient.id,
      before: { editorId: lucia.userId },
      after: null,
    });
  });

  it("refuses every practitioner, an editor removing themselves included, changing nothing", async () => {
    const { organization, lucia, marta } = await room();
    const { patient } = expectOk(await organization.registerPatient(lucia, juan));
    const entries = (await auditEntriesFor(organization, patient.id)).length;

    for (const caller of [lucia, marta]) {
      expect(
        await organization.removePatientEditor(caller, {
          patientId: patient.id,
          editorId: lucia.userId,
        }),
      ).toEqual({ ok: false, reason: "forbidden" });
    }
    expect(await editorsOf(organization, patient.id)).toEqual([
      { name: "Lucía Díaz", active: true },
    ]);
    expect(await auditEntriesFor(organization, patient.id)).toHaveLength(entries);
  });

  it("answers notFound for a member not on the list", async () => {
    const { organization, lucia, marta } = await room();
    const { patient } = expectOk(await organization.registerPatient(lucia, juan));

    expect(
      await organization.removePatientEditor(adminCaller, {
        patientId: patient.id,
        editorId: marta.userId,
      }),
    ).toEqual({ ok: false, reason: "notFound" });
  });
});

describe("an editor who stops counting", () => {
  /** `lucia` registers `juan`, so edits him. */
  async function luciaEditsJuan() {
    const { organization, lucia, marta } = await room();
    const { patient } = expectOk(await organization.registerPatient(lucia, juan));
    /** Whether `lucia` sees `juan` in full, and whether she may add `marta` as his editor. */
    const luciaActs = async () => ({
      opened: await organization.getPatient(lucia, { patientId: patient.id }),
      added: await organization.addPatientEditor(lucia, {
        patientId: patient.id,
        editorId: marta.userId,
      }),
    });
    return { organization, lucia, patient, luciaActs };
  }

  it("is refused once deactivated, staying on the list, and counts again once reactivated", async () => {
    const { organization, lucia, patient, luciaActs } = await luciaEditsJuan();
    await organization.setMemberActive(adminCaller, { memberId: lucia.userId, active: false });

    expect(await luciaActs()).toEqual({
      opened: { ok: false, reason: "unauthenticated" },
      added: { ok: false, reason: "unauthenticated" },
    });
    expect(await editorsOf(organization, patient.id)).toEqual([
      { name: "Lucía Díaz", active: false },
    ]);

    await organization.setMemberActive(adminCaller, { memberId: lucia.userId, active: true });

    expect(await luciaActs()).toMatchObject({
      opened: { ok: true, inFull: true },
      added: { ok: true },
    });
  });

  it("is refused once the practitioner role is removed, staying on the list, and counts again once it is given back", async () => {
    const { organization, lucia, patient, luciaActs } = await luciaEditsJuan();
    expectOk(
      await organization.updateMember(adminCaller, {
        memberId: lucia.userId,
        roles: ["receptionist"],
      }),
    );

    // As a receptionist she still sees him in full, but no longer edits him.
    expect(await luciaActs()).toMatchObject({
      opened: { ok: true, inFull: true },
      added: { ok: false, reason: "forbidden" },
    });
    expect(await editorsOf(organization, patient.id)).toEqual([
      { name: "Lucía Díaz", active: false },
    ]);

    expectOk(
      await organization.updateMember(adminCaller, {
        memberId: lucia.userId,
        roles: ["practitioner"],
      }),
    );

    expect(await luciaActs()).toMatchObject({
      opened: { ok: true, inFull: true },
      added: { ok: true },
    });
  });
});

describe("the patients with no active editor", () => {
  async function withoutActiveEditor(organization: OrganizationStub, caller: Caller) {
    return organization.listPatients(caller, { includeInactive: false, withoutActiveEditor: true });
  }

  it("lists exactly those whose editors are all deactivated or lost the role, and those with none", async () => {
    const { organization, lucia, marta, receptionist } = await room();
    const ana = (await addStaff(organization, "Ana Gómez")).caller;
    const register = async (caller: Caller, lastName: string) =>
      expectOk(
        await organization.registerPatient(caller, { ...juan, lastName, confirmDuplicates: true }),
      ).patient;
    await register(lucia, "Activo");
    const deactivated = await register(marta, "Desactivado");
    const lostRole = await register(ana, "Sinrol");
    const none = await register(receptionist, "Ninguno");
    const shared = await register(marta, "Compartido");
    expectOk(
      await organization.addPatientEditor(marta, { patientId: shared.id, editorId: lucia.userId }),
    );
    await organization.setMemberActive(adminCaller, { memberId: marta.userId, active: false });
    expectOk(
      await organization.updateMember(adminCaller, {
        memberId: ana.userId,
        roles: ["receptionist"],
      }),
    );

    const listed = expectOk(await withoutActiveEditor(organization, adminCaller));

    expect(listed.patients.map(({ id }) => id)).toEqual([deactivated.id, none.id, lostRole.id]);
    expect(listed.total).toBe(3);
  });

  it("is what a search finds within, for an admin who filters on it", async () => {
    const { organization, lucia, receptionist } = await room();
    expectOk(await organization.registerPatient(lucia, juan));
    const { patient: editorless } = expectOk(
      await organization.registerPatient(receptionist, { ...juan, confirmDuplicates: true }),
    );

    const found = expectOk(
      await organization.searchPatients(adminCaller, {
        query: juan.lastName,
        includeInactive: false,
        withoutActiveEditor: true,
      }),
    );

    expect(found.patients.map(({ id }) => id)).toEqual([editorless.id]);
  });

  it("says it is empty only because of inactive patients when an inactive one has no active editor", async () => {
    const { organization, lucia, receptionist } = await room();
    expectOk(await organization.registerPatient(lucia, juan));
    const listed = async () =>
      expectOk(await withoutActiveEditor(organization, adminCaller)).onlyInactive;

    expect(await listed()).toBe(false);

    const { patient } = expectOk(
      await organization.registerPatient(receptionist, { ...juan, confirmDuplicates: true }),
    );
    expectOk(await organization.setPatientActive(adminCaller, { id: patient.id, active: false }));

    expect(await listed()).toBe(true);
  });

  it("is refused to a practitioner, as a list and as a search", async () => {
    const { organization, lucia } = await room();
    await organization.registerPatient(lucia, juan);

    expect(await withoutActiveEditor(organization, lucia)).toEqual({
      ok: false,
      reason: "forbidden",
    });
    expect(
      await organization.searchPatients(lucia, {
        query: juan.lastName,
        includeInactive: false,
        withoutActiveEditor: true,
      }),
    ).toEqual({ ok: false, reason: "forbidden" });
  });
});

describe("the backfill of existing patients", () => {
  it("makes the practitioner who registered a patient its editor, and a patient registered by anyone else gets none", async () => {
    const { organization, lucia, receptionist } = await room();
    const adminPractitioner = await addMember(organization, ["admin", "practitioner"]);
    const marta = await addMember(organization, ["practitioner"]);
    const byLucia = expectOk(await organization.registerPatient(lucia, juan)).patient;
    const byReception = expectOk(
      await organization.registerPatient(receptionist, { ...juan, confirmDuplicates: true }),
    ).patient;
    const byAdminPractitioner = expectOk(
      await organization.registerPatient(adminPractitioner, {
        ...juan,
        editorId: marta.userId,
        confirmDuplicates: true,
      }),
    ).patient;
    // As the migration finds them: no list yet.
    await inStorage(organization, (database) => {
      database.delete(patientEditor).run();
      for (const statement of editorBackfill) {
        database.run(sql.raw(statement));
      }
    });

    expect(await editorsOf(organization, byLucia.id)).toEqual([
      { name: "Lucía Díaz", active: true },
    ]);
    expect(await editorsOf(organization, byReception.id)).toEqual([]);
    expect(await editorsOf(organization, byAdminPractitioner.id)).toEqual([
      { name: "Miembro admin practitioner", active: true },
    ]);
  });
});
