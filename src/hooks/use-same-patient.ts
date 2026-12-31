import { patientSearchMatches } from "#/components/patient-search.ts";
import type { PatientValues } from "#/components/patient-values.ts";
import { documentTypeToSave } from "#/components/person-form.ts";
import { usePatientSearch } from "#/components/use-patient-search.ts";
import { phoneToSave } from "#/lib/argentine-phone.ts";
import { documentSchema } from "#/lib/patients.ts";
import { phoneSpellings } from "#/lib/phones.ts";
import { listedInFull } from "#/organization/patients.ts";

const everyone = { includeInactive: true, withoutActiveEditor: false };

/** The document written, as it would be saved, once it is whole. */
function writtenDocument({ documentType, documentNumber }: PatientValues) {
  const read = documentSchema.safeParse({
    documentType: documentTypeToSave(documentType),
    documentNumber,
  });
  return read.success && read.data.documentNumber !== null ? read.data : null;
}

/** What the search finds a document by: it matches digits alone, so the most of them written together. */
const searchedDigits = (documentNumber: string) =>
  (documentNumber.match(/\d+/g) ?? []).toSorted((one, other) => other.length - one.length)[0] ?? "";

/**
 * Who else has the phone or the document being written, for their form to say it, among the patients
 * the viewer sees: only what changed since it `opened` is looked up. The save checks them all again.
 */
export function useSamePatient(
  values: PatientValues,
  opened: PatientValues,
  ownId: string | undefined,
) {
  const phone = values.phone === opened.phone ? null : phoneToSave(values.phone);
  const changesDocument =
    values.documentType !== opened.documentType || values.documentNumber !== opened.documentNumber;
  const document = changesDocument ? writtenDocument(values) : null;
  const spellings = phone === null ? [] : phoneSpellings(phone);
  const byPhone = patientSearchMatches(usePatientSearch(phone ?? "", everyone));
  const byDocument = patientSearchMatches(
    usePatientSearch(searchedDigits(document?.documentNumber ?? ""), everyone),
  );
  return {
    phone: byPhone?.find(
      (other) => other.id !== ownId && listedInFull(other) && spellings.includes(other.phone),
    ),
    document: byDocument?.find(
      (other) =>
        other.id !== ownId &&
        other.documentType === document?.documentType &&
        other.documentNumber === document.documentNumber,
    ),
  };
}
