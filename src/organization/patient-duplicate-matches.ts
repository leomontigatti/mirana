import type { DocumentType } from "#/lib/patients.ts";
import { normalizeText } from "#/lib/search-text.ts";

// What the duplicate check counts as a likely duplicate (docs/domain/patients.md
// § Identity): the rules alone, which `checkDuplicates` in `patients.ts` runs
// against the registry.

/**
 * Why a registration or an edit matched an existing patient: by `phone` or
 * `nameAndBirthDate` when the caller sees them in full, by `name` alone when
 * they do not.
 */
export type DuplicateMatch = "phone" | "nameAndBirthDate" | "name";

/** The fields the duplicate check reads, as the patient schemas output them. */
export interface DuplicateFields {
  firstName: string;
  lastName: string;
  phone: string;
  documentType: DocumentType | null;
  documentNumber: string | null;
  birthDate: string | null;
}

/** Whether an edit changes a field the duplicate check reads. */
export function changesDuplicateFields(before: DuplicateFields, after: DuplicateFields): boolean {
  return (
    ["firstName", "lastName", "phone", "documentType", "documentNumber", "birthDate"] as const
  ).some((field) => before[field] !== after[field]);
}

const fullName = (fields: { firstName: string; lastName: string }) =>
  normalizeText(`${fields.firstName} ${fields.lastName}`);

/**
 * Why `row` matches `fields`. One the caller sees in full matches by phone, or
 * by name and birth date; one they do not, by name alone, whatever the birth
 * date, so a first booking with only a name and a phone still finds them, and
 * never by phone, which would give away whose number it is.
 */
export function duplicateMatches(
  row: DuplicateFields,
  fields: DuplicateFields,
  inFull: boolean,
): DuplicateMatch[] {
  const sameName = fullName(row) === fullName(fields);
  if (!inFull) {
    return sameName ? ["name"] : [];
  }
  return [
    row.phone === fields.phone && "phone",
    fields.birthDate !== null &&
      row.birthDate === fields.birthDate &&
      sameName &&
      "nameAndBirthDate",
  ].filter((match): match is DuplicateMatch => typeof match === "string");
}
