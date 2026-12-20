import { describe, expect, it } from "vite-plus/test";

import {
  addStaff,
  adminCaller,
  expectOk,
  setUpTestOrganization,
} from "#/organization/organization.test-support.ts";
import type { OrganizationStub } from "#/organization/organization.test-support.ts";

// What a practitioner sees and changes of a patient they do not edit
// (ADR-0022, docs/domain/patients.md § Editors): their name and document, and
// nothing else; an editor and an admin see and change them in full.

const juan = {
  firstName: "Juan",
  lastName: "Pérez",
  chosenName: "Juancho",
  documentType: "dni" as const,
  documentNumber: "30123456",
  birthDate: "1990-04-12",
  address: "Av. Colón 100",
  phone: { country: "AR", number: "3515551234" },
};

/** Juan's name and document: all a practitioner who does not edit him sees. */
const juanIdentity = {
  firstName: "Juan",
  lastName: "Pérez",
  chosenName: "Juancho",
  documentType: "dni",
  documentNumber: "30123456",
};

/** A room shared by two practitioners: `lucia` registers Juan and so edits him; `marta` does not. */
async function sharedRoom() {
  const { organization } = await setUpTestOrganization();
  const lucia = (await addStaff(organization, "Lucía Díaz")).caller;
  const marta = (await addStaff(organization, "Marta Sosa")).caller;
  const { patient } = expectOk(await organization.registerPatient(lucia, juan));
  const insurer = expectOk(
    await organization.createInsurer(adminCaller, { name: "OSDE", kind: "prepaga" }),
  ).insurer;
  return { organization, lucia, marta, patient, insurer };
}

async function listed(organization: OrganizationStub, caller: { userId: string }) {
  return expectOk(await organization.listPatients(caller, { includeInactive: false })).patients;
}

describe("the patient list", () => {
  it("shows a practitioner a patient they do not edit by id, names and document only", async () => {
    const { organization, marta, patient } = await sharedRoom();

    expect(await listed(organization, marta)).toEqual([{ id: patient.id, ...juanIdentity }]);
  });

  it("shows the patient in full to their editor and to an admin", async () => {
    const { organization, lucia, patient } = await sharedRoom();

    for (const caller of [lucia, adminCaller]) {
      expect(await listed(organization, caller)).toEqual([
        expect.objectContaining({
          id: patient.id,
          phone: "+5493515551234",
          address: "Av. Colón 100",
          insurerName: null,
        }),
      ]);
    }
  });
});

describe("opening a patient", () => {
  it("gives a practitioner who does not edit them their name and document only", async () => {
    const { organization, marta, patient } = await sharedRoom();

    expect(await organization.getPatient(marta, { patientId: patient.id })).toEqual({
      ok: true,
      inFull: false,
      patient: { id: patient.id, ...juanIdentity },
    });
  });

  it("gives their editor and an admin the patient in full", async () => {
    const { organization, lucia, patient } = await sharedRoom();

    for (const caller of [lucia, adminCaller]) {
      expect(await organization.getPatient(caller, { patientId: patient.id })).toMatchObject({
        ok: true,
        inFull: true,
        patient: { id: patient.id, phone: "+5493515551234", address: "Av. Colón 100" },
      });
    }
  });
});

describe("changing a patient", () => {
  const changes = {
    "their details": (organization: OrganizationStub, caller: { userId: string }, id: string) =>
      organization.updatePatient(caller, { ...juan, address: "Calle 2", patientId: id }),
    "their WhatsApp consent": (
      organization: OrganizationStub,
      caller: { userId: string },
      id: string,
    ) => organization.setWhatsappConsent(caller, { patientId: id, whatsappConsent: false }),
  };

  for (const [what, change] of Object.entries(changes)) {
    it(`refuses ${what} to a practitioner who does not edit them, changing nothing`, async () => {
      const { organization, marta, patient } = await sharedRoom();

      expect(await change(organization, marta, patient.id)).toEqual({
        ok: false,
        reason: "forbidden",
      });
      expect(
        expectOk(await organization.getPatient(adminCaller, { patientId: patient.id })).patient,
      ).toEqual(patient);
    });

    it(`lets their editor and an admin change ${what}`, async () => {
      const { organization, lucia, patient } = await sharedRoom();

      expect(await change(organization, lucia, patient.id)).toMatchObject({ ok: true });
      expect(await change(organization, adminCaller, patient.id)).toMatchObject({ ok: true });
    });
  }
});

describe("a patient's coverage", () => {
  it("is refused to a practitioner who does not edit them, read or changed, changing nothing", async () => {
    const { organization, lucia, marta, patient, insurer } = await sharedRoom();
    const { coverage } = expectOk(
      await organization.addCoverage(lucia, {
        patientId: patient.id,
        insurerId: insurer.id,
        plan: null,
        memberNumber: "111",
      }),
    );
    const forbidden = { ok: false, reason: "forbidden" };

    expect(await organization.listCoverages(marta, { patientId: patient.id })).toEqual(forbidden);
    expect(
      await organization.updateCoverage(marta, {
        coverageId: coverage.id,
        insurerId: insurer.id,
        plan: "210",
        memberNumber: "222",
      }),
    ).toEqual(forbidden);
    expect(await organization.removeCoverage(marta, { coverageId: coverage.id })).toEqual(
      forbidden,
    );
    expect(
      expectOk(await organization.listCoverages(lucia, { patientId: patient.id })).coverages,
    ).toEqual([coverage]);
  });

  it("refuses adding one to a practitioner who does not edit them, and lets an admin", async () => {
    const { organization, marta, patient, insurer } = await sharedRoom();
    const input = { patientId: patient.id, insurerId: insurer.id, plan: null, memberNumber: "1" };

    expect(await organization.addCoverage(marta, input)).toEqual({
      ok: false,
      reason: "forbidden",
    });
    expect(await organization.addCoverage(adminCaller, input)).toMatchObject({ ok: true });
  });
});

describe("a patient's guardians", () => {
  const ana = {
    name: "Ana Pérez",
    relationship: "parent",
    phone: { country: "AR", number: "3515550000" },
  } as const;

  it("are refused to a practitioner who does not edit them, read or changed, changing nothing", async () => {
    const { organization, lucia, marta, patient } = await sharedRoom();
    const { guardian } = expectOk(
      await organization.addGuardian(lucia, { ...ana, patientId: patient.id }),
    );
    const forbidden = { ok: false, reason: "forbidden" };

    expect(await organization.listGuardians(marta, { patientId: patient.id })).toEqual(forbidden);
    expect(
      await organization.addGuardian(marta, { ...ana, name: "Otra Pérez", patientId: patient.id }),
    ).toEqual(forbidden);
    expect(
      await organization.updateGuardian(marta, {
        ...ana,
        name: "Otra Pérez",
        guardianId: guardian.id,
      }),
    ).toEqual(forbidden);
    expect(
      await organization.setMessageContact(marta, {
        patientId: patient.id,
        guardianId: guardian.id,
      }),
    ).toEqual(forbidden);
    expect(await organization.removeGuardian(marta, { guardianId: guardian.id })).toEqual(
      forbidden,
    );
    expect(
      expectOk(await organization.listGuardians(adminCaller, { patientId: patient.id })).guardians,
    ).toEqual([guardian]);
  });

  it("are changed by an admin", async () => {
    const { organization, patient } = await sharedRoom();

    expect(
      await organization.addGuardian(adminCaller, { ...ana, patientId: patient.id }),
    ).toMatchObject({ ok: true });
  });
});
