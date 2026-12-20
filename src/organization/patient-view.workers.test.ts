import { describe, expect, it } from "vite-plus/test";

import {
  addStaff,
  adminCaller,
  expectOk,
  setUpTestOrganization,
} from "#/organization/organization.test-support.ts";
import type { OrganizationStub } from "#/organization/organization.test-support.ts";
import type { Patient } from "#/organization/patients.ts";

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

describe("a receptionist", () => {
  it("opens, lists and finds by phone a patient they do not edit in full, and changes them", async () => {
    const { organization, patient } = await sharedRoom();
    const rita = (await addStaff(organization, "Rita Paz", ["receptionist"])).caller;
    const inFull = expect.objectContaining({ id: patient.id, phone: "+5493515551234" });

    expect(await organization.getPatient(rita, { patientId: patient.id })).toMatchObject({
      ok: true,
      inFull: true,
      patient: { id: patient.id, phone: "+5493515551234", address: "Av. Colón 100" },
    });
    expect(await listed(organization, rita)).toEqual([inFull]);
    expect(
      expectOk(
        await organization.searchPatients(rita, { query: "3515551234", includeInactive: false }),
      ).patients,
    ).toEqual([inFull]);
    expectOk(
      await organization.updatePatient(rita, {
        ...juan,
        address: "Calle 9",
        patientId: patient.id,
      }),
    );
    expect(
      expectOk(await organization.getPatient(adminCaller, { patientId: patient.id })).patient,
    ).toMatchObject({ address: "Calle 9" });
  });
});

describe("changing a patient", () => {
  type Caller = { userId: string };
  type Turn = 0 | 1;
  type Stored = string | boolean | null;
  /** A change that sets its value for the turn, and reads it back off the stored patient. */
  interface ChangeCase {
    set: (
      organization: OrganizationStub,
      caller: Caller,
      id: string,
      turn: Turn,
    ) => Promise<{ ok: boolean }>;
    stored: (patient: Patient) => Stored;
    values: readonly [Stored, Stored];
  }
  const addresses = ["Calle 2", "Calle 3"] as const;
  const consents = [false, true] as const;
  const changes = {
    "their details": {
      set: (organization, caller, id, turn) =>
        organization.updatePatient(caller, { ...juan, address: addresses[turn], patientId: id }),
      stored: (patient) => patient.address,
      values: addresses,
    },
    "their WhatsApp consent": {
      set: (organization, caller, id, turn) =>
        organization.setWhatsappConsent(caller, { patientId: id, whatsappConsent: consents[turn] }),
      stored: (patient) => patient.whatsappConsent,
      values: consents,
    },
  } satisfies Record<string, ChangeCase>;

  async function storedPatient(organization: OrganizationStub, patientId: string) {
    const opened = expectOk(await organization.getPatient(adminCaller, { patientId }));
    if (!opened.inFull) {
      throw new Error("An admin sees every patient in full");
    }
    return opened.patient;
  }

  for (const [what, { set, stored, values }] of Object.entries<ChangeCase>(changes)) {
    it(`refuses ${what} to a practitioner who does not edit them, changing nothing`, async () => {
      const { organization, marta, patient } = await sharedRoom();

      expect(await set(organization, marta, patient.id, 0)).toEqual({
        ok: false,
        reason: "forbidden",
      });
      expect(await storedPatient(organization, patient.id)).toEqual(patient);
    });

    it(`lets their editor and an admin change ${what}, each change stored`, async () => {
      const { organization, lucia, patient } = await sharedRoom();

      expect(await set(organization, lucia, patient.id, 0)).toMatchObject({ ok: true });
      expect(stored(await storedPatient(organization, patient.id))).toBe(values[0]);
      expect(await set(organization, adminCaller, patient.id, 1)).toMatchObject({ ok: true });
      expect(stored(await storedPatient(organization, patient.id))).toBe(values[1]);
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

  it("refuses adding one to a practitioner who does not edit them, adding nothing, and lets an admin", async () => {
    const { organization, marta, patient, insurer } = await sharedRoom();
    const input = { patientId: patient.id, insurerId: insurer.id, plan: null, memberNumber: "1" };
    const coverages = async () =>
      expectOk(await organization.listCoverages(adminCaller, { patientId: patient.id })).coverages;

    expect(await organization.addCoverage(marta, input)).toEqual({
      ok: false,
      reason: "forbidden",
    });
    expect(await coverages()).toEqual([]);
    expect(await organization.addCoverage(adminCaller, input)).toMatchObject({ ok: true });
    expect(await coverages()).toEqual([expect.objectContaining({ memberNumber: "1" })]);
  });
});

describe("a patient's guardians", () => {
  const ana = {
    name: "Ana Pérez",
    relationship: "parent",
    phone: { country: "AR", number: "3515550000" },
  } as const;

  it("are refused to a practitioner who does not edit them, read or changed, changing nothing, and added by an admin", async () => {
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
    expect(
      await organization.addGuardian(adminCaller, {
        ...ana,
        name: "Otra Pérez",
        patientId: patient.id,
      }),
    ).toMatchObject({ ok: true });
  });
});

describe("searching patients", () => {
  const search = async (
    organization: OrganizationStub,
    caller: { userId: string },
    query: string,
  ) =>
    expectOk(await organization.searchPatients(caller, { query, includeInactive: false })).patients;

  it("finds a patient a practitioner does not edit by name or document, as their identity, never by phone", async () => {
    const { organization, marta, patient } = await sharedRoom();

    for (const query of ["perez juan", "30123456"]) {
      expect(await search(organization, marta, query)).toEqual([
        { id: patient.id, ...juanIdentity },
      ]);
    }
    for (const query of ["3515551234", "5551234"]) {
      expect(await search(organization, marta, query)).toEqual([]);
    }
  });

  it("finds the patient in full, by phone too, for their editor and an admin", async () => {
    const { organization, lucia, patient } = await sharedRoom();

    for (const caller of [lucia, adminCaller]) {
      expect(await search(organization, caller, "3515551234")).toEqual([
        expect.objectContaining({ id: patient.id, phone: "+5493515551234", insurerName: null }),
      ]);
    }
  });
});

describe("the duplicate check", () => {
  const otherPhone = { country: "AR", number: "1144449876" };

  it("warns a practitioner of a patient they do not edit with the same name, whatever the birth date, as their identity", async () => {
    const { organization, marta, patient } = await sharedRoom();
    const warning = {
      ok: false,
      reason: "possibleDuplicates",
      candidates: [{ patient: { id: patient.id, ...juanIdentity }, matches: ["name"] }],
    };

    for (const birthDate of ["1985-01-01", undefined]) {
      expect(
        await organization.registerPatient(marta, {
          firstName: "juan",
          lastName: "PEREZ",
          phone: otherPhone,
          birthDate,
        }),
      ).toEqual(warning);
    }
  });

  it("warns a practitioner editing their own patient into the name of one they do not edit", async () => {
    const { organization, marta, patient } = await sharedRoom();
    const own = expectOk(
      await organization.registerPatient(marta, {
        firstName: "Ana",
        lastName: "Sosa",
        phone: otherPhone,
      }),
    ).patient;

    expect(
      await organization.updatePatient(marta, {
        patientId: own.id,
        firstName: "Juan",
        lastName: "Pérez",
        phone: otherPhone,
      }),
    ).toEqual({
      ok: false,
      reason: "possibleDuplicates",
      candidates: [{ patient: { id: patient.id, ...juanIdentity }, matches: ["name"] }],
    });
  });

  it("does not warn a practitioner of the phone of a patient they do not edit", async () => {
    const { organization, marta } = await sharedRoom();

    expect(
      await organization.registerPatient(marta, {
        firstName: "Lucía",
        lastName: "Gómez",
        phone: juan.phone,
      }),
    ).toMatchObject({ ok: true });
  });

  it("refuses a practitioner the document of a patient they do not edit, naming them by their identity", async () => {
    const { organization, marta, patient } = await sharedRoom();

    expect(
      await organization.registerPatient(marta, {
        firstName: "Lucía",
        lastName: "Gómez",
        phone: otherPhone,
        documentType: "dni",
        documentNumber: "30.123.456",
        confirmDuplicates: true,
      }),
    ).toEqual({ ok: false, reason: "documentTaken", patient: { id: patient.id, ...juanIdentity } });
  });
});
