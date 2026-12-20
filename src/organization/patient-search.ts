import { and, eq, like, or, sql } from "drizzle-orm";
import * as z from "zod";

import { parsePhone, phoneSpellings } from "#/lib/phones.ts";
import {
  matchFragments,
  normalizeText,
  similarityTo,
  wordMatches,
  wordsOf,
} from "#/lib/search-text.ts";

import { seesPatientInFull } from "#/lib/access.ts";

import { inList } from "#/organization/database.ts";
import type { Database } from "#/organization/database.ts";
import type { Acting } from "#/organization/members.ts";
import { editorIdsByPatient, editorlessFilter } from "#/organization/patient-editors.ts";
import { identityOf, patientColumns, toPatient } from "#/organization/patients.ts";
import type { ListedPatient, PatientIdentity } from "#/organization/patients.ts";
import { coverage, insurer, patient } from "#/organization/schema.ts";

// The search box as reception types. SQLite has neither `unaccent` nor
// `pg_trgm` (#135): the object keeps each patient's names normalized in
// `search_name`, narrows the rows in SQL to those that can match, and scores
// what is left in code, by trigrams as `pg_trgm` did.

const searchLimit = 20;

const searchOptionsSchema = z.object({
  query: z.string().max(200),
  includeInactive: z.boolean(),
  /** Only the patients with no editor who counts, as the admin's list filters them. */
  withoutActiveEditor: z.boolean().default(false),
});

export type SearchOptions = z.input<typeof searchOptionsSchema>;

/**
 * What a typed query looks for: its words, matched against the names; and,
 * when it is only digits and separators, those digits and the phone it reads
 * as, in both its Argentine spellings: `3515551234` reads as a landline, and
 * the phone field stores those digits as a mobile.
 */
function searchTerms(query: string) {
  const words = wordsOf(normalizeText(query));
  const digits = query.replace(/[\s.()+-]/g, "");
  if (!/^\d+$/.test(digits)) {
    return { words, digits: null, phones: [] };
  }
  const phone = parsePhone(query);
  return { words, digits, phones: phone ? phoneSpellings(phone) : [] };
}

type SearchTerms = ReturnType<typeof searchTerms>;

/**
 * How a patient's document or phone matches the query's digits: wholly, in
 * part, or not. The phone counts only when `byPhone`.
 */
function digitsMatch(
  row: { documentNumber: string | null; phone: string },
  { digits, phones }: SearchTerms,
  byPhone: boolean,
): "exact" | "partial" | null {
  if (digits === null) {
    return null;
  }
  const phone = byPhone ? row.phone : null;
  if (row.documentNumber === digits || (phone !== null && phones.includes(phone))) {
    return "exact";
  }
  return row.documentNumber?.includes(digits) || phone?.includes(digits) ? "partial" : null;
}

const byName = new Intl.Collator("es", { sensitivity: "base" });

/**
 * Finds patients as reception types: every word of the query in any of their
 * names, in any order and with or without accents, a near miss included;
 * digits in their document or phone too. A patient `acting` does not see in
 * full is found by name or document only, since a phone match would give away
 * whose number it is, and comes back as their identity. An admin may search
 * only the patients with no active editor. Best matches first,
 * the first 20 of them, with `more` when others match too.
 */
export function searchPatients(
  database: Database,
  acting: Acting,
  options: SearchOptions,
):
  | { ok: true; patients: (ListedPatient | PatientIdentity)[]; more: boolean }
  | { ok: false; reason: "invalidInput" | "forbidden" } {
  const parsed = searchOptionsSchema.safeParse(options);
  if (!parsed.success) {
    return { ok: false, reason: "invalidInput" };
  }
  const editorless = editorlessFilter(database, acting, parsed.data.withoutActiveEditor);
  if (editorless === null) {
    return { ok: false, reason: "forbidden" };
  }
  const terms = searchTerms(parsed.data.query);
  const { words, digits, phones } = terms;
  if (words.length === 0) {
    return { ok: true, patients: [], more: false };
  }
  const similarity = similarityTo(words.join(" "));
  const padded = sql`' ' || ${patient.searchName} || ' '`;
  const couldMatch = and(
    ...words.map((word) =>
      or(...matchFragments(word).map((fragment) => sql`${padded} like ${`%${fragment}%`}`)),
    ),
  );
  const digitsCouldMatch = digits
    ? or(
        like(patient.documentNumber, `%${digits}%`),
        like(patient.phone, `%${digits}%`),
        phones.length > 0 ? inList(patient.phone, phones) : undefined,
      )
    : undefined;
  const rows = database
    .select({ ...patientColumns, insurerName: insurer.name, searchName: patient.searchName })
    .from(patient)
    .leftJoin(coverage, eq(coverage.patientId, patient.id))
    .leftJoin(insurer, eq(insurer.id, coverage.insurerId))
    .where(
      and(
        parsed.data.includeInactive ? undefined : eq(patient.active, true),
        editorless,
        or(couldMatch, digitsCouldMatch),
      ),
    )
    .all();
  const editors = editorIdsByPatient(
    database,
    rows.map((row) => row.id),
  );
  const scored = rows
    .flatMap(({ searchName, ...row }) => {
      const inFull = seesPatientInFull(acting, editors.get(row.id) ?? []);
      const byDigits = digitsMatch(row, terms, inFull);
      if (!byDigits && !words.every((word) => wordMatches(word, searchName))) {
        return [];
      }
      return [{ row, inFull, score: byDigits === "exact" ? 1 : similarity(searchName) }];
    })
    .sort(
      (a, b) =>
        b.score - a.score ||
        byName.compare(a.row.lastName, b.row.lastName) ||
        byName.compare(a.row.firstName, b.row.firstName),
    );
  return {
    ok: true,
    patients: scored
      .slice(0, searchLimit)
      .map(({ row, inFull }) => (inFull ? toPatient(row) : identityOf(row))),
    more: scored.length > searchLimit,
  };
}
