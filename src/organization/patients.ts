import { and, asc, count, desc, eq, like, max, ne, not, or } from "drizzle-orm";
import * as z from "zod";

import { seesPatientInFull } from "#/lib/access.ts";
import { changedFields, createdFields } from "#/lib/audit-fields.ts";
import { practiceTimeZone } from "#/lib/dates.ts";
import {
  isMinor,
  patientActiveChangeSchema,
  patientInputSchema,
  patientPageSize,
  patientUpdateSchema,
  whatsappConsentChangeSchema,
  optOutDecisionSchema,
} from "#/lib/patients.ts";
import { phoneSpellings } from "#/lib/phones.ts";
import { today } from "#/lib/schedules.ts";
import type {
  DocumentType,
  DuplicateConfirmation,
  FirstEditor,
  PatientActiveChange,
  PatientInput,
  PatientUpdate,
  WhatsappConsentChange,
  OptOutDecision,
} from "#/lib/patients.ts";

import { recordAudit } from "#/organization/audit.ts";
import { inList } from "#/organization/database.ts";
import type { Database, Writer } from "#/organization/database.ts";
import type { Acting } from "#/organization/members.ts";
import {
  editorIdsByPatient,
  firstEditorOf,
  hasActiveEditor,
  insertEditor,
  seesInFull,
} from "#/organization/patient-editors.ts";
import { isHeldUnder, liftOptOutHold, optOutPendingSince } from "#/organization/opt-out-holds.ts";
import { dropQueuedForPatient, requeueForPatient } from "#/organization/outbox.ts";
import { normalizeText, wordsOf } from "#/lib/search-text.ts";
import {
  changesDuplicateFields,
  duplicateMatches,
} from "#/organization/patient-duplicate-matches.ts";
import type { DuplicateFields, DuplicateMatch } from "#/organization/patient-duplicate-matches.ts";
import { coverage, guardian, insurer, patient } from "#/organization/schema.ts";
import { readerOf } from "#/organization/conversation-access.ts";
import { conversation, whatsappMessage } from "#/organization/whatsapp-schema.ts";
import { relinkPatient } from "#/organization/whatsapp-messages.ts";
import { byName } from "#/organization/name-order.ts";

// The organization's patient registry. Reception, admins and practitioners
// register patients, a registration with its first editor
// (`patient-editors.ts`); who sees and changes one in full is decided per
// patient, by their editors list (ADR-0022): anyone else sees their name and
// document only. Only an admin deactivates one (the object's requirements).
// Nothing is deleted. Every change is written to the audit log in its own
// transaction. Registering, and an edit to a patient's names,
// phone, document or birth date, run the duplicate check first.

export interface Patient {
  id: string;
  firstName: string;
  lastName: string;
  chosenName: string | null;
  documentType: DocumentType | null;
  documentNumber: string | null;
  /** A local date, `YYYY-MM-DD`. */
  birthDate: string | null;
  /** E.164. */
  phone: string;
  address: string | null;
  whatsappConsent: boolean;
  /** Unix milliseconds. */
  whatsappConsentAt: number;
  whatsappConsentBy: string;
  active: boolean;
  /** No birth date yet (ui: "Incompleto"). */
  incompletePatient: boolean;
  /** Under 18 today in the practice's time zone; never with no birth date. */
  minor: boolean;
}

/** A patient as a list shows them; a private patient has no insurer. */
export type ListedPatient = Patient & { insurerName: string | null };

/**
 * A patient as one who does not see them in full sees them (ADR-0022): their
 * names and document, so nobody registers them twice, and nothing else.
 */
export type PatientIdentity = Pick<
  Patient,
  "id" | "firstName" | "lastName" | "chosenName" | "documentType" | "documentNumber"
>;

/** `row` cut down to its `PatientIdentity`. */
export function identityOf(row: PatientIdentity): PatientIdentity {
  const { id, firstName, lastName, chosenName, documentType, documentNumber } = row;
  return { id, firstName, lastName, chosenName, documentType, documentNumber };
}

/** Whether a patient came in full, not as their identity alone. */
export function listedInFull<Full extends Patient>(row: Full | PatientIdentity): row is Full {
  return "phone" in row;
}

export interface DuplicateCandidate {
  /** In full, or by their identity alone when the caller does not see them in full. */
  patient: Patient | PatientIdentity;
  matches: DuplicateMatch[];
}

type Refusal = "invalidInput" | "notFound";

/** A change to a patient the caller does not see in full. */
const forbidden = { ok: false, reason: "forbidden" } as const;

type Result<T> = ({ ok: true } & T) | { ok: false; reason: Refusal };

/**
 * The duplicate check's answers: the document blocks, naming its holder; a
 * phone or a name only warn, until the caller confirms.
 */
export type DuplicateRefusal =
  | { ok: false; reason: "documentTaken"; patient: Patient | PatientIdentity }
  | { ok: false; reason: "possibleDuplicates"; candidates: DuplicateCandidate[] };

const invalidInput = { ok: false, reason: "invalidInput" } as const;
const notFound = { ok: false, reason: "notFound" } as const;

export const patientIdSchema = z.uuid();

export const patientColumns = {
  id: patient.id,
  firstName: patient.firstName,
  lastName: patient.lastName,
  chosenName: patient.chosenName,
  documentType: patient.documentType,
  documentNumber: patient.documentNumber,
  birthDate: patient.birthDate,
  phone: patient.phone,
  address: patient.address,
  whatsappConsent: patient.whatsappConsent,
  whatsappConsentAt: patient.whatsappConsentAt,
  whatsappConsentBy: patient.whatsappConsentBy,
  active: patient.active,
};

type PatientRow = Omit<Patient, "incompletePatient" | "minor">;

// The organization's offices are all in Argentina, so its date is the default
// zone's.
export function toPatient<Row extends PatientRow>(row: Row) {
  return {
    ...row,
    incompletePatient: row.birthDate === null,
    minor: isMinor(row.birthDate, today(practiceTimeZone)),
  };
}

/**
 * The fields an audit entry records: the registration data. The id is the
 * entry's own, the active flag has its own actions, and when and by whom
 * consent was given is the entry's time and user.
 */
function auditedValues({
  id: _id,
  active: _active,
  whatsappConsentAt: _at,
  whatsappConsentBy: _by,
  ...values
}: PatientRow) {
  return values;
}

/**
 * The names the search box matches: the words of the legal names and the
 * chosen name, normalized, one space apart.
 */
function searchNameOf(fields: { firstName: string; lastName: string; chosenName: string | null }) {
  return wordsOf(
    normalizeText(`${fields.firstName} ${fields.lastName} ${fields.chosenName ?? ""}`),
  ).join(" ");
}

export function findPatient(writer: Writer, patientId: string) {
  return writer.select(patientColumns).from(patient).where(eq(patient.id, patientId)).get();
}

/**
 * Runs the duplicate check for `fields` as `acting`, leaving out the patient
 * `exceptId` (the one being edited); each patient it names comes as `acting`
 * sees them. The unique index on the document backs the first step; this
 * lookup is what names the holder.
 */
function checkDuplicates(
  writer: Writer,
  acting: Acting,
  fields: DuplicateFields,
  options: { exceptId?: string; confirmed: boolean },
): DuplicateRefusal | null {
  const others = options.exceptId ? ne(patient.id, options.exceptId) : undefined;
  if (fields.documentType && fields.documentNumber) {
    const holder = writer
      .select(patientColumns)
      .from(patient)
      .where(
        and(
          others,
          eq(patient.documentType, fields.documentType),
          eq(patient.documentNumber, fields.documentNumber),
        ),
      )
      .get();
    if (holder) {
      const shown = seesInFull(writer, acting, holder.id) ? toPatient(holder) : identityOf(holder);
      return { ok: false, reason: "documentTaken", patient: shown };
    }
  }
  if (options.confirmed) {
    return null;
  }
  // The rows that may match, a superset: the names are compared in code,
  // normalized as the search reads them.
  const searchName = searchNameOf({ ...fields, chosenName: null });
  const rows = writer
    .select(patientColumns)
    .from(patient)
    .where(
      and(
        others,
        or(
          eq(patient.phone, fields.phone),
          eq(patient.searchName, searchName),
          like(patient.searchName, `${searchName} %`),
        ),
      ),
    )
    .orderBy(...byName(patient.lastName, patient.firstName))
    .all();
  const editors = editorIdsByPatient(
    writer,
    rows.map((row) => row.id),
  );
  const candidates = rows.flatMap((row) => {
    const inFull = seesPatientInFull(acting, editors.get(row.id) ?? []);
    const matches = duplicateMatches(row, fields, inFull);
    if (matches.length === 0) {
      return [];
    }
    return [{ patient: inFull ? toPatient(row) : identityOf(row), matches }];
  });
  return candidates.length === 0 ? null : { ok: false, reason: "possibleDuplicates", candidates };
}

const listOptionsSchema = z.object({
  includeInactive: z.boolean(),
  /** Only the patients with no editor who counts: an admin's list, to give each one. */
  withoutActiveEditor: z.boolean().default(false),
  page: z.number().int().positive().default(1),
});

export type PatientListOptions = z.input<typeof listOptionsSchema>;

export interface PatientPage {
  /** In full, or by their identity alone when the caller does not see them in full. */
  patients: (ListedPatient | PatientIdentity)[];
  total: number;
  page: number;
  /** The default list shows none, yet some patients exist, all inactive. */
  onlyInactive: boolean;
}

/** Patients with their insurer: a patient has at most one coverage, so a patient is one row. */
function selectListedPatients(database: Database) {
  return database
    .select({ ...patientColumns, insurerName: insurer.name })
    .from(patient)
    .leftJoin(coverage, eq(coverage.patientId, patient.id))
    .leftJoin(insurer, eq(insurer.id, coverage.insurerId));
}

/**
 * One page of the registry, each patient as `acting` sees them; a page past
 * the end answers with the last one. Only an admin asks for the patients with
 * no active editor.
 */
export function listPatients(
  database: Database,
  acting: Acting,
  options: PatientListOptions,
): Result<PatientPage> | typeof forbidden {
  const parsed = listOptionsSchema.safeParse(options);
  if (!parsed.success) {
    return invalidInput;
  }
  const { includeInactive, withoutActiveEditor } = parsed.data;
  if (withoutActiveEditor && !acting.roles.includes("admin")) {
    return forbidden;
  }
  const editorless = withoutActiveEditor ? not(hasActiveEditor(database)) : undefined;
  const shown = and(includeInactive ? undefined : eq(patient.active, true), editorless);
  const { total } = database.select({ total: count() }).from(patient).where(shown).get() ?? {
    total: 0,
  };
  const page = Math.min(parsed.data.page, Math.max(1, Math.ceil(total / patientPageSize)));
  const rows = selectListedPatients(database)
    .where(shown)
    .orderBy(...byName(patient.lastName, patient.firstName), asc(patient.id))
    .limit(patientPageSize)
    .offset((page - 1) * patientPageSize)
    .all();
  const onlyInactive =
    !includeInactive &&
    total === 0 &&
    database.select({ id: patient.id }).from(patient).where(editorless).limit(1).get() !==
      undefined;
  const editors = editorIdsByPatient(
    database,
    rows.map((row) => row.id),
  );
  const patients = rows.map((row) =>
    seesPatientInFull(acting, editors.get(row.id) ?? []) ? toPatient(row) : identityOf(row),
  );
  return { ok: true, patients, total, page, onlyInactive };
}

/** A patient's page as `acting` sees it: in full, or their identity alone. */
type PatientView =
  | {
      inFull: true;
      patient: Patient;
      optOutPendingSince: number | null;
      conversationId: string | null;
    }
  | { inFull: false; patient: PatientIdentity };

export function getPatient(
  database: Database,
  acting: Acting,
  input: { patientId: string },
): Result<PatientView> {
  const patientId = patientIdSchema.safeParse(input.patientId);
  if (!patientId.success) {
    return notFound;
  }
  const found = findPatient(database, patientId.data);
  if (!found) {
    return notFound;
  }
  if (!seesInFull(database, acting, found.id)) {
    return { ok: true, inFull: false, patient: identityOf(found) };
  }
  return {
    ok: true,
    inFull: true,
    patient: toPatient(found),
    optOutPendingSince: optOutPendingSince(database, found.id),
    conversationId: conversationOf(database, acting, found),
  };
}

/**
 * The conversation the patient's messages go to, as `acting` may open it: that
 * of the number they reach the patient at (their contact guardian's, or their
 * own), under either of its spellings, the one written in last when both have
 * one. An outgoing reminder alone starts it too; none before any message.
 */
function conversationOf(database: Database, acting: Acting, found: { id: string; phone: string }) {
  const contact = database
    .select({ phone: guardian.phone })
    .from(guardian)
    .where(and(eq(guardian.patientId, found.id), eq(guardian.messageContact, true)))
    .get();
  const row = database
    .select({ id: conversation.id })
    .from(conversation)
    .leftJoin(whatsappMessage, eq(whatsappMessage.conversationId, conversation.id))
    .where(
      and(
        inList(conversation.phone, phoneSpellings(contact?.phone ?? found.phone)),
        readerOf(database, acting).visible,
      ),
    )
    .groupBy(conversation.id)
    .orderBy(desc(max(whatsappMessage.sentAt)))
    .get();
  return row?.id ?? null;
}

/**
 * Registers a patient with their first editor (`firstEditorOf`). `patientId`
 * is the id the sandbox keeps for a patient it registers again on each step
 * (`assistant-sandbox.ts`).
 */
export function registerPatient(
  database: Database,
  acting: Acting,
  input: PatientInput & DuplicateConfirmation & FirstEditor,
  { patientId }: { patientId?: string } = {},
): Result<{ patient: Patient }> | DuplicateRefusal | { ok: false; reason: "invalidEditor" } {
  const parsed = patientInputSchema.safeParse(input);
  if (!parsed.success) {
    return invalidInput;
  }
  return database.transaction((tx) => {
    const firstEditor = firstEditorOf(tx, acting, input.editorId);
    if (!firstEditor.ok) {
      return firstEditor;
    }
    const duplicates = checkDuplicates(tx, acting, parsed.data, {
      confirmed: input.confirmDuplicates === true,
    });
    if (duplicates) {
      return duplicates;
    }
    const created = tx
      .insert(patient)
      .values({
        ...(patientId && { id: patientId }),
        ...parsed.data,
        searchName: searchNameOf(parsed.data),
        whatsappConsentAt: Date.now(),
        whatsappConsentBy: acting.userId,
      })
      .returning(patientColumns)
      .get();
    recordAudit(tx, acting.userId, {
      action: "create",
      entityType: "patient",
      entityId: created.id,
      patientId: created.id,
      before: null,
      after: createdFields(auditedValues(created)),
    });
    if (firstEditor.editorId !== null) {
      insertEditor(tx, acting, created.id, firstEditor.editorId);
    }
    relinkPatient(tx, created.id);
    return { ok: true as const, patient: toPatient(created) };
  });
}

/**
 * Replaces a patient's registration data with `input`'s. An edit that changes
 * a field the duplicate check reads is checked again.
 */
export function updatePatient(
  database: Database,
  acting: Acting,
  input: PatientUpdate & DuplicateConfirmation,
): Result<{ patient: Patient }> | DuplicateRefusal | typeof forbidden {
  const parsed = patientUpdateSchema.safeParse(input);
  if (!parsed.success) {
    return invalidInput;
  }
  const { patientId, ...fields } = parsed.data;
  return database.transaction((tx) => {
    const current = findPatient(tx, patientId);
    if (!current) {
      return notFound;
    }
    if (!seesInFull(tx, acting, patientId)) {
      return forbidden;
    }
    if (changesDuplicateFields(current, fields)) {
      const duplicates = checkDuplicates(tx, acting, fields, {
        exceptId: patientId,
        confirmed: input.confirmDuplicates === true,
      });
      if (duplicates) {
        return duplicates;
      }
    }
    const updated = tx
      .update(patient)
      .set({ ...fields, searchName: searchNameOf(fields) })
      .where(eq(patient.id, patientId))
      .returning(patientColumns)
      .get();
    auditUpdate(tx, acting, current, updated);
    if (updated.phone !== current.phone) {
      relinkPatient(tx, patientId);
    }
    return { ok: true as const, patient: toPatient(updated) };
  });
}

function auditUpdate(writer: Writer, acting: Acting, before: PatientRow, after: PatientRow) {
  const changed = changedFields(auditedValues(before), auditedValues(after));
  if (!changed) {
    return;
  }
  recordAudit(writer, acting.userId, {
    action: "update",
    entityType: "patient",
    entityId: after.id,
    patientId: after.id,
    ...changed,
  });
}

/**
 * Turns WhatsApp consent off when the patient asks, or back on, which records
 * who gave it and when, as registration does. Either answers an
 * opt-out-looking reply that holds the patient (`opt-out-holds.ts`): off drops
 * their held messages with the rest, and on while consent is on keeps the
 * patient, whose held messages then go, read again as they are by then.
 */
export function setWhatsappConsent(
  database: Database,
  acting: Acting,
  input: WhatsappConsentChange,
): Result<{ patient: Patient }> | typeof forbidden {
  const parsed = whatsappConsentChangeSchema.safeParse(input);
  if (!parsed.success) {
    return invalidInput;
  }
  const { patientId, whatsappConsent } = parsed.data;
  return database.transaction((tx) => changeConsent(tx, acting, patientId, whatsappConsent));
}

/**
 * Decides on a patient the reply `messageId` held, under it in the
 * conversation: as `setWhatsappConsent`, refused once someone decided, so a
 * page loaded before that changes nothing.
 */
export function decideOptOut(
  database: Database,
  acting: Acting,
  input: OptOutDecision,
): Result<object> | { ok: false; reason: "decided" } | typeof forbidden {
  const parsed = optOutDecisionSchema.safeParse(input);
  if (!parsed.success) {
    return invalidInput;
  }
  const { patientId, messageId, whatsappConsent } = parsed.data;
  return database.transaction((tx) => {
    if (!isHeldUnder(tx, patientId, messageId)) {
      return { ok: false as const, reason: "decided" as const };
    }
    const changed = changeConsent(tx, acting, patientId, whatsappConsent);
    return changed.ok ? { ok: true as const } : changed;
  });
}

function changeConsent(
  tx: Writer,
  acting: Acting,
  patientId: string,
  whatsappConsent: boolean,
): Result<{ patient: Patient }> | typeof forbidden {
  const current = findPatient(tx, patientId);
  if (!current) {
    return notFound;
  }
  if (!seesInFull(tx, acting, patientId)) {
    return forbidden;
  }
  const held = liftOptOutHold(tx, acting, patientId, whatsappConsent);
  if (current.whatsappConsent === whatsappConsent) {
    if (held) {
      recordAudit(tx, acting.userId, {
        action: "update",
        entityType: "patient",
        entityId: patientId,
        patientId,
        before: { optOutPending: true },
        after: { optOutPending: false },
      });
    }
    return { ok: true as const, patient: toPatient(current) };
  }
  return { ok: true as const, patient: applyConsent(tx, acting, current, whatsappConsent) };
}

/** Turns `current`'s consent to `whatsappConsent`, which differs: their queued messages go or are dropped. */
function applyConsent(tx: Writer, acting: Acting, current: PatientRow, whatsappConsent: boolean) {
  const updated = tx
    .update(patient)
    .set(
      whatsappConsent
        ? { whatsappConsent, whatsappConsentAt: Date.now(), whatsappConsentBy: acting.userId }
        : { whatsappConsent },
    )
    .where(eq(patient.id, current.id))
    .returning(patientColumns)
    .get();
  if (whatsappConsent) {
    requeueForPatient(tx, current.id);
  } else {
    dropQueuedForPatient(tx, current.id);
  }
  auditUpdate(tx, acting, current, updated);
  return toPatient(updated);
}

// Deactivating a patient sends their future appointments to the
// to-reschedule list once appointments port (#138).
export function setPatientActive(
  database: Database,
  acting: Acting,
  input: PatientActiveChange,
): Result<object> {
  const parsed = patientActiveChangeSchema.safeParse(input);
  if (!parsed.success) {
    return invalidInput;
  }
  const { id, active } = parsed.data;
  return database.transaction((tx) => {
    const current = findPatient(tx, id);
    if (!current) {
      return notFound;
    }
    if (current.active === active) {
      return { ok: true as const };
    }
    tx.update(patient).set({ active }).where(eq(patient.id, id)).run();
    recordAudit(tx, acting.userId, {
      action: active ? "reactivate" : "deactivate",
      entityType: "patient",
      entityId: id,
      patientId: id,
      before: { active: !active },
      after: { active },
    });
    return { ok: true as const };
  });
}
