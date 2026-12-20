import { and, asc, eq, exists, not, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import * as z from "zod";

import { editsPatient, seesPatientInFull } from "#/lib/access.ts";
import { editorChangeSchema } from "#/lib/patients.ts";
import type { EditorChange } from "#/lib/patients.ts";

import { recordAudit } from "#/organization/audit.ts";
import { inList } from "#/organization/database.ts";
import type { Database, Writer } from "#/organization/database.ts";
import type { Acting } from "#/organization/members.ts";
import { member, patient, patientEditor } from "#/organization/schema.ts";

// A patient's editors list (ADR-0022, docs/domain/patients.md § Editors): the
// practitioners who see and change the patient in full. The practitioner who
// registers a patient is the first; an admin who registers one names it. Any
// editor, or an admin, adds another; only an admin removes one (the object's
// requirement). No admin is put on a list for being one. Every change to a
// list is audited.

export interface PatientEditor {
  userId: string;
  name: string;
  /** An active member holding the practitioner role: whether they count as an editor. */
  active: boolean;
  /** Unix milliseconds. */
  addedAt: number;
}

/** An active practitioner, as a member: whom a patient's editors list may gain. */
interface EditorChoice {
  userId: string;
  name: string;
}

type EditorRefusal =
  | "invalidInput"
  | "notFound"
  | "forbidden"
  /** The member named is not an active practitioner. */
  | "invalidEditor";

type Refused = { ok: false; reason: EditorRefusal };

const refused = (reason: EditorRefusal): Refused => ({ ok: false, reason });

const holdsPractitionerRole = (row: { active: boolean; roles: readonly string[] }) =>
  row.active && row.roles.includes("practitioner");

/** The user ids on the patient's editors list, whether or not each counts: what `seesPatientInFull` reads. */
function editorIdsOf(writer: Writer, patientId: string): string[] {
  return writer
    .select({ memberId: patientEditor.memberId })
    .from(patientEditor)
    .where(eq(patientEditor.patientId, patientId))
    .all()
    .map((row) => row.memberId);
}

/** Whether `acting` sees the patient in full, by their editors list (`seesPatientInFull`). */
export function seesInFull(writer: Writer, acting: Acting, patientId: string): boolean {
  return seesPatientInFull(acting, editorIdsOf(writer, patientId));
}

/** `editorIdsOf` for each of `patientIds` at once: a patient with no editor is left out. */
export function editorIdsByPatient(writer: Writer, patientIds: readonly string[]) {
  const editors = new Map<string, string[]>();
  if (patientIds.length === 0) {
    return editors;
  }
  const rows = writer
    .select({ patientId: patientEditor.patientId, memberId: patientEditor.memberId })
    .from(patientEditor)
    .where(inList(patientEditor.patientId, patientIds))
    .all();
  for (const { patientId, memberId } of rows) {
    editors.set(patientId, [...(editors.get(patientId) ?? []), memberId]);
  }
  return editors;
}

/**
 * Whether the joined `patient` row has an editor who counts: an active member
 * holding the practitioner role, the rule `holdsPractitionerRole` reads.
 */
function hasActiveEditor(database: Database) {
  return exists(
    database
      .select({ one: patientEditor.memberId })
      .from(patientEditor)
      .innerJoin(member, eq(member.userId, patientEditor.memberId))
      .where(
        and(
          eq(patientEditor.patientId, patient.id),
          eq(member.active, true),
          sql`exists (select 1 from json_each(${member.roles}) where value = 'practitioner')`,
        ),
      ),
  );
}

/**
 * The condition of the filter on the patients with no active editor, which only
 * an admin asks for (to give each one): `null` when `acting` may not, nothing
 * when `wanted` is off.
 */
export function editorlessFilter(
  database: Database,
  acting: Acting,
  wanted: boolean,
): SQL | undefined | null {
  if (!wanted) {
    return undefined;
  }
  return acting.roles.includes("admin") ? not(hasActiveEditor(database)) : null;
}

function isActivePractitioner(writer: Writer, userId: string): boolean {
  const row = writer
    .select({ active: member.active, roles: member.roles })
    .from(member)
    .where(eq(member.userId, userId))
    .get();
  return row !== undefined && holdsPractitionerRole(row);
}

const namedEditorSchema = editorChangeSchema.shape.editorId.nullish();

/**
 * Who is first on the list of a patient `acting` registers: an admin names an
 * active practitioner; a practitioner is it themselves; anyone else, the
 * assistant included, leaves the list empty. Only an admin names one.
 */
export function firstEditorOf(
  writer: Writer,
  acting: Acting,
  named: unknown,
): { ok: true; editorId: string | null } | { ok: false; reason: "invalidInput" | "invalidEditor" } {
  const invalidInput = { ok: false, reason: "invalidInput" } as const;
  const parsed = namedEditorSchema.safeParse(named);
  if (!parsed.success) {
    return invalidInput;
  }
  const editorId = parsed.data ?? null;
  if (!acting.roles.includes("admin")) {
    if (editorId !== null) {
      return invalidInput;
    }
    return { ok: true, editorId: acting.roles.includes("practitioner") ? acting.userId : null };
  }
  if (editorId === null) {
    return invalidInput;
  }
  if (!isActivePractitioner(writer, editorId)) {
    return { ok: false, reason: "invalidEditor" };
  }
  return { ok: true, editorId };
}

/** Puts `editorId` on the patient's list, as `acting`, with its audit entry, in `writer`'s transaction. */
export function insertEditor(writer: Writer, acting: Acting, patientId: string, editorId: string) {
  writer
    .insert(patientEditor)
    .values({ patientId, memberId: editorId, addedBy: acting.userId })
    .run();
  recordAudit(writer, acting.userId, {
    action: "addEditor",
    entityType: "patient",
    entityId: patientId,
    patientId,
    before: null,
    after: { editorId },
  });
}

const patientIdSchema = z.uuid();

function patientExists(writer: Writer, patientId: string) {
  return (
    writer.select({ id: patient.id }).from(patient).where(eq(patient.id, patientId)).get() !==
    undefined
  );
}

/** The patient's editors list, by name, those who no longer count included. */
export function listPatientEditors(
  database: Database,
  input: { patientId: string },
): { ok: true; editors: PatientEditor[] } | Refused {
  const patientId = patientIdSchema.safeParse(input.patientId);
  if (!patientId.success || !patientExists(database, patientId.data)) {
    return refused("notFound");
  }
  const rows = database
    .select({
      userId: member.userId,
      name: member.name,
      active: member.active,
      roles: member.roles,
      addedAt: patientEditor.addedAt,
    })
    .from(patientEditor)
    .innerJoin(member, eq(member.userId, patientEditor.memberId))
    .where(eq(patientEditor.patientId, patientId.data))
    .orderBy(asc(member.name), asc(member.userId))
    .all();
  return {
    ok: true,
    editors: rows.map((row) => ({
      userId: row.userId,
      name: row.name,
      active: holdsPractitionerRole(row),
      addedAt: row.addedAt,
    })),
  };
}

type EditorChoiceList = { ok: true; practitioners: EditorChoice[] };

/** The active practitioners, by name: whom a registration or an addition may name. */
export function listEditorChoices(database: Database): EditorChoiceList {
  const rows = database
    .select({
      userId: member.userId,
      name: member.name,
      active: member.active,
      roles: member.roles,
    })
    .from(member)
    .where(eq(member.active, true))
    .orderBy(asc(member.name), asc(member.userId))
    .all();
  return {
    ok: true,
    practitioners: rows.filter(holdsPractitionerRole).map(({ userId, name }) => ({ userId, name })),
  };
}

/**
 * Adds an active practitioner to the patient's list, as one who edits the
 * patient: an admin, or an editor who counts; never a receptionist. One already on it stays,
 * with no new entry.
 */
export function addPatientEditor(
  database: Database,
  acting: Acting,
  input: EditorChange,
): { ok: true } | Refused {
  const parsed = editorChangeSchema.safeParse(input);
  if (!parsed.success) {
    return refused("invalidInput");
  }
  const { patientId, editorId } = parsed.data;
  return database.transaction((tx) => {
    if (!patientExists(tx, patientId)) {
      return refused("notFound");
    }
    const editorIds = editorIdsOf(tx, patientId);
    if (!editsPatient(acting, editorIds)) {
      return refused("forbidden");
    }
    if (!isActivePractitioner(tx, editorId)) {
      return refused("invalidEditor");
    }
    if (!editorIds.includes(editorId)) {
      insertEditor(tx, acting, patientId, editorId);
    }
    return { ok: true as const };
  });
}

/** Takes a member off the patient's list: an admin's correction. */
export function removePatientEditor(
  database: Database,
  acting: Acting,
  input: EditorChange,
): { ok: true } | Refused {
  const parsed = editorChangeSchema.safeParse(input);
  if (!parsed.success) {
    return refused("invalidInput");
  }
  const { patientId, editorId } = parsed.data;
  return database.transaction((tx) => {
    const removed = tx
      .delete(patientEditor)
      .where(and(eq(patientEditor.patientId, patientId), eq(patientEditor.memberId, editorId)))
      .returning({ memberId: patientEditor.memberId })
      .get();
    if (!removed) {
      return refused("notFound");
    }
    recordAudit(tx, acting.userId, {
      action: "removeEditor",
      entityType: "patient",
      entityId: patientId,
      patientId,
      before: { editorId },
      after: null,
    });
    return { ok: true as const };
  });
}
