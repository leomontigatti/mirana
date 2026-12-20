import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import type { GuardianInput } from "#/lib/guardians.ts";

import {
  addMember,
  adminCaller,
  inStorage,
  setUpTestOrganization,
} from "#/organization/organization.test-support.ts";
import { guardian } from "#/organization/schema.ts";

const missing = "00000000-0000-4000-8000-000000000000";
const patientFields = {
  firstName: "Tomás",
  lastName: "Pérez",
  phone: { country: "AR", number: "3515551234" },
};
const laura = {
  name: "Laura Gómez",
  relationship: "parent",
  phone: { country: "AR", number: "3514123456" },
} as const;

afterEach(() => {
  vi.useRealTimers();
});

/** A registered patient, edited by two practitioners. */
async function patientWithGuardians() {
  const { organization } = await setUpTestOrganization();
  const editor = await addMember(organization, ["practitioner"]);
  const coEditor = await addMember(organization, ["practitioner"]);
  const registered = await organization.registerPatient(editor, patientFields);
  if (!registered.ok) {
    throw new Error(`registerPatient refused: ${registered.reason}`);
  }
  const patientId = registered.patient.id;
  const shared = await organization.addPatientEditor(editor, {
    patientId,
    editorId: coEditor.userId,
  });
  if (!shared.ok) {
    throw new Error(`addPatientEditor refused: ${shared.reason}`);
  }

  const add = async (caller: typeof adminCaller, input: Partial<GuardianInput> = {}) => {
    const result = await organization.addGuardian(caller, { patientId, ...laura, ...input });
    if (!result.ok) {
      throw new Error(`addGuardian refused: ${result.reason}`);
    }
    return result.guardian;
  };
  const guardians = async () => {
    const result = await organization.listGuardians(editor, { patientId });
    if (!result.ok) {
      throw new Error(`listGuardians refused: ${result.reason}`);
    }
    return result.guardians;
  };
  const contact = (guardianId: string | null, caller: typeof adminCaller = editor) =>
    organization.setMessageContact(caller, { patientId, guardianId });
  const contactName = async () =>
    (await guardians()).find((row) => row.messageContact)?.name ?? null;
  /** The patient's entries about `entityType`, oldest first. */
  const history = async (entityType: string) => {
    const result = await organization.getPatientHistory(adminCaller, { patientId });
    if (!result.ok) {
      throw new Error(`getPatientHistory refused: ${result.reason}`);
    }
    return result.entries
      .filter((entry) => entry.entityType === entityType)
      .map(({ action, userId, before, after }) => ({ action, userId, before, after }))
      .reverse();
  };
  return {
    organization,
    editor,
    coEditor,
    patientId,
    add,
    guardians,
    contact,
    contactName,
    history,
  };
}

describe("a patient's guardians", () => {
  it("lets the patient's editors and admins add guardians, the phone read as a patient's", async () => {
    const { editor, coEditor, patientId, add, guardians } = await patientWithGuardians();

    const mother = await add(editor, {
      documentType: "dni",
      documentNumber: "28.123.456",
    });
    await add(adminCaller, {
      name: "Pedro Pérez",
      relationship: "parent",
      phone: { country: "other", number: "+34612345678" },
    });
    await add(coEditor, { name: "Ana Pérez", relationship: "other" });

    expect(mother).toEqual({
      id: expect.any(String),
      patientId,
      name: "Laura Gómez",
      relationship: "parent",
      documentType: "dni",
      documentNumber: "28123456",
      phone: "+5493514123456",
      messageContact: false,
    });
    expect((await guardians()).map(({ name, phone }) => ({ name, phone }))).toEqual([
      { name: "Laura Gómez", phone: "+5493514123456" },
      { name: "Pedro Pérez", phone: "+34612345678" },
      { name: "Ana Pérez", phone: "+5493514123456" },
    ]);
  });

  it("refuses a phone that is not a number, or has no area code", async () => {
    const { organization, editor, patientId } = await patientWithGuardians();

    for (const number of ["123", "4123456"]) {
      const phone = { country: "AR", number };
      expect(await organization.addGuardian(editor, { ...laura, patientId, phone })).toEqual({
        ok: false,
        reason: "invalidInput",
      });
    }
  });

  it("refuses a relationship other than a parent, a tutor or other, on adding and on editing", async () => {
    const { organization, editor, patientId, add, guardians, history } =
      await patientWithGuardians();
    const added = await add(editor);
    const entriesBefore = await history("guardian");

    const adding = await organization.addGuardian(editor, {
      ...laura,
      patientId,
      // @ts-expect-error: a relationship the form never offers, as a request could send it.
      relationship: "Abuela",
    });
    const editing = await organization.updateGuardian(editor, {
      ...laura,
      name: "Laura Gómez de Paz",
      guardianId: added.id,
      // @ts-expect-error: a relationship the form never offers, as a request could send it.
      relationship: "Abuela",
    });

    expect([adding, editing]).toEqual([
      { ok: false, reason: "invalidInput" },
      { ok: false, reason: "invalidInput" },
    ]);
    expect(await guardians()).toEqual([added]);
    expect(await history("guardian")).toEqual(entriesBefore);
  });

  it("edits a guardian's fields", async () => {
    const { organization, editor, coEditor, add } = await patientWithGuardians();
    const added = await add(editor, { documentType: "dni", documentNumber: "28123456" });

    const result = await organization.updateGuardian(coEditor, {
      guardianId: added.id,
      name: "Laura Gómez",
      relationship: "tutor",
      phone: { country: "AR", number: "3514441111" },
    });

    expect(result).toMatchObject({
      ok: true,
      guardian: {
        relationship: "tutor",
        phone: "+5493514441111",
        documentType: null,
        documentNumber: null,
      },
    });
  });

  it("removes a guardian", async () => {
    const { organization, editor, add, guardians } = await patientWithGuardians();
    const added = await add(editor);
    const other = await add(editor, { name: "Pedro Pérez" });

    expect(await organization.removeGuardian(editor, { guardianId: added.id })).toEqual({
      ok: true,
    });
    expect((await guardians()).map((row) => row.id)).toEqual([other.id]);
  });

  it("refuses guardian calls to a caller who is not a member", async () => {
    const { organization, editor, patientId, add, contact } = await patientWithGuardians();
    const added = await add(editor);
    const stranger = { userId: "user-stranger" };

    for (const result of [
      await organization.listGuardians(stranger, { patientId }),
      await organization.addGuardian(stranger, { ...laura, patientId }),
      await organization.updateGuardian(stranger, { ...laura, guardianId: added.id }),
      await organization.removeGuardian(stranger, { guardianId: added.id }),
      await contact(added.id, stranger),
    ]) {
      expect(result).toEqual({ ok: false, reason: "unauthenticated" });
    }
  });

  it("answers notFound for a patient or a guardian that is not there", async () => {
    const { organization, editor, contact } = await patientWithGuardians();

    for (const result of [
      await organization.listGuardians(editor, { patientId: missing }),
      await organization.addGuardian(editor, { ...laura, patientId: missing }),
      await organization.updateGuardian(editor, { ...laura, guardianId: missing }),
      await organization.removeGuardian(editor, { guardianId: missing }),
      await organization.setMessageContact(editor, { patientId: missing, guardianId: null }),
      await contact(missing),
    ]) {
      expect(result).toEqual({ ok: false, reason: "notFound" });
    }
  });
});

describe("the message contact", () => {
  it("is the patient until a guardian is chosen, and is one guardian at most", async () => {
    const { editor, coEditor, add, guardians, contact, contactName } = await patientWithGuardians();
    const mother = await add(editor);
    const father = await add(editor, { name: "Pedro Pérez", relationship: "parent" });
    expect(await contactName()).toBeNull();

    expect(await contact(mother.id)).toEqual({ ok: true });
    expect(await contactName()).toBe("Laura Gómez");

    expect(await contact(father.id, coEditor)).toEqual({ ok: true });
    expect((await guardians()).filter((row) => row.messageContact).map((row) => row.id)).toEqual([
      father.id,
    ]);

    expect(await contact(null, adminCaller)).toEqual({ ok: true });
    expect(await contactName()).toBeNull();
  });

  it("stays on a guardian whose details are edited, as the form saves them with WhatsApp off", async () => {
    const { organization, editor, add, contact, contactName } = await patientWithGuardians();
    const mother = await add(editor);
    expect(await contact(mother.id)).toEqual({ ok: true });

    expect(
      await organization.updateGuardian(editor, {
        guardianId: mother.id,
        name: "Laura Gómez de Pérez",
        relationship: "parent",
        phone: { country: "AR", number: "3514441111" },
      }),
    ).toMatchObject({ ok: true });

    expect(await contactName()).toBe("Laura Gómez de Pérez");
  });

  it("refuses another patient's guardian", async () => {
    const { organization, editor, add, contact } = await patientWithGuardians();
    const other = await organization.registerPatient(editor, {
      firstName: "Lucía",
      lastName: "Paz",
      phone: { country: "AR", number: "3515559999" },
    });
    if (!other.ok) {
      throw new Error("registerPatient refused");
    }
    const theirs = await add(editor, { patientId: other.patient.id });

    expect(await contact(theirs.id)).toEqual({ ok: false, reason: "notFound" });
  });

  it("keeps at most one contact per patient in storage", async () => {
    const { organization, editor, patientId, add, contact } = await patientWithGuardians();
    await add(editor);
    const second = await add(editor, { name: "Pedro Pérez" });
    await contact(second.id);

    // Past the object's methods, on its storage.
    await expect(
      inStorage(organization, (database) =>
        database
          .insert(guardian)
          .values({
            patientId,
            name: "Otra",
            relationship: "other",
            phone: "+5493514123456",
            messageContact: true,
          })
          .run(),
      ),
    ).rejects.toThrow();
  });

  it("falls back to the patient when the guardian who is the contact is removed", async () => {
    const { organization, editor, add, contact, contactName, history } =
      await patientWithGuardians();
    const mother = await add(editor);
    await add(editor, { name: "Pedro Pérez" });
    await contact(mother.id);

    await organization.removeGuardian(editor, { guardianId: mother.id });

    expect(await contactName()).toBeNull();
    expect((await history("patient")).at(-1)).toEqual({
      action: "update",
      userId: editor.userId,
      before: { messageContact: "Laura Gómez" },
      after: { messageContact: null },
    });
  });

  it("writes nothing when the contact asked for is the one already set", async () => {
    const { editor, add, contact, history } = await patientWithGuardians();
    const mother = await add(editor);
    await contact(mother.id);
    await contact(mother.id);
    await contact(null);
    await contact(null);

    expect(
      (await history("patient")).filter((entry) => "messageContact" in (entry.after ?? {})),
    ).toHaveLength(2);
  });
});

describe("the audit log", () => {
  it("writes each guardian change to the patient's history", async () => {
    const { organization, editor, coEditor, add, history } = await patientWithGuardians();
    const mother = await add(editor, { documentType: "dni", documentNumber: "28123456" });
    await organization.updateGuardian(coEditor, {
      guardianId: mother.id,
      ...laura,
      relationship: "tutor",
      documentType: "dni",
      documentNumber: "28123456",
    });
    await organization.removeGuardian(adminCaller, { guardianId: mother.id });

    const fields = {
      name: "Laura Gómez",
      documentType: "dni",
      documentNumber: "28123456",
      phone: "+5493514123456",
    };
    expect(await history("guardian")).toEqual([
      {
        action: "create",
        userId: editor.userId,
        before: null,
        after: { ...fields, relationship: "parent" },
      },
      {
        action: "update",
        userId: coEditor.userId,
        before: { relationship: "parent" },
        after: { relationship: "tutor" },
      },
      {
        action: "delete",
        userId: adminCaller.userId,
        before: { ...fields, relationship: "tutor" },
        after: null,
      },
    ]);
  });

  it("writes each change of message contact on the patient, the guardian by name", async () => {
    const { editor, coEditor, add, contact, history } = await patientWithGuardians();
    const mother = await add(editor);
    const father = await add(editor, { name: "Pedro Pérez" });
    await contact(mother.id);
    await contact(father.id, coEditor);
    await contact(null, adminCaller);

    expect(
      (await history("patient")).filter((entry) => "messageContact" in (entry.after ?? {})),
    ).toEqual([
      {
        action: "update",
        userId: editor.userId,
        before: { messageContact: null },
        after: { messageContact: "Laura Gómez" },
      },
      {
        action: "update",
        userId: coEditor.userId,
        before: { messageContact: "Laura Gómez" },
        after: { messageContact: "Pedro Pérez" },
      },
      {
        action: "update",
        userId: adminCaller.userId,
        before: { messageContact: "Pedro Pérez" },
        after: { messageContact: null },
      },
    ]);
  });
});

describe("minors", () => {
  async function minorOn(instant: string, birthDate: string | null) {
    const { organization, editor, patientId } = await patientWithGuardians();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(instant));
    const updated = await organization.updatePatient(editor, {
      ...patientFields,
      patientId,
      birthDate,
    });
    const found = await organization.getPatient(editor, { patientId });
    vi.useRealTimers();
    if (!updated.ok || !found.ok || !found.inFull) {
      throw new Error("updatePatient or getPatient refused");
    }
    expect(updated.patient.minor).toBe(found.patient.minor);
    return { minor: found.patient.minor, incompletePatient: found.patient.incompletePatient };
  }

  it("is a minor until their 18th birthday in the practice's time zone", async () => {
    // 23:59 of the eve in Buenos Aires (UTC-3), then midnight of the birthday.
    expect(await minorOn("2026-10-28T02:59:00Z", "2008-10-28")).toMatchObject({ minor: true });
    expect(await minorOn("2026-10-28T03:00:00Z", "2008-10-28")).toMatchObject({ minor: false });
    expect(await minorOn("2026-10-28T03:00:00Z", "2015-06-01")).toMatchObject({ minor: true });
  });

  it("comes of age on 1 March when born on 29 February", async () => {
    expect(await minorOn("2026-03-01T02:59:00Z", "2008-02-29")).toMatchObject({ minor: true });
    expect(await minorOn("2026-03-01T03:00:00Z", "2008-02-29")).toMatchObject({ minor: false });
  });

  it("is not a minor with no birth date, but incomplete", async () => {
    expect(await minorOn("2026-10-28T12:00:00Z", null)).toEqual({
      minor: false,
      incompletePatient: true,
    });
  });
});
