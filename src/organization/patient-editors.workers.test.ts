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

  it("refuses an editor who lost the practitioner role, who stays on the list without counting", async () => {
    const { organization, lucia, marta } = await room();
    const { patient } = expectOk(await organization.registerPatient(lucia, juan));
    await inStorage(organization, (database) =>
      database.run(
        sql`update member set roles = '["receptionist"]' where user_id = ${lucia.userId}`,
      ),
    );

    expect(
      await organization.addPatientEditor(lucia, { patientId: patient.id, editorId: marta.userId }),
    ).toEqual({ ok: false, reason: "forbidden" });
    expect(await editorsOf(organization, patient.id)).toEqual([
      { name: "Lucía Díaz", active: false },
    ]);
  });

  it("refuses to add a member who is not an active practitioner", async () => {
    const { organization, lucia, receptionist } = await room();
    const { patient } = expectOk(await organization.registerPatient(lucia, juan));

    expect(
      await organization.addPatientEditor(lucia, {
        patientId: patient.id,
        editorId: receptionist.userId,
      }),
    ).toEqual({ ok: false, reason: "invalidEditor" });
    expect(await editorsOf(organization, patient.id)).toHaveLength(1);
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

    for (const caller of [lucia, marta]) {
      expect(
        await organization.removePatientEditor(caller, {
          patientId: patient.id,
          editorId: lucia.userId,
        }),
      ).toEqual({ ok: false, reason: "forbidden" });
    }
    expect(await editorsOf(organization, patient.id)).toHaveLength(1);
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
