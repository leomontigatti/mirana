import { patientSearchMatches } from "#/components/patient-search.ts";
import type { PatientValues } from "#/components/patient-values.ts";
import { documentTypeToSave } from "#/components/person-form.ts";
import { usePatientSearch } from "#/components/use-patient-search.ts";
import { phoneToSave } from "#/lib/argentine-phone.ts";
import { documentSchema } from "#/lib/patients.ts";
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
  const byPhone = patientSearchMatches(usePatientSearch(phone ?? "", everyone));
  const byDocument = patientSearchMatches(
    usePatientSearch(document?.documentNumber ?? "", everyone),
  );
  return {
    phone: byPhone?.find(
      (other) => other.id !== ownId && listedInFull(other) && other.phone === phone,
    ),
    document: byDocument?.find(
      (other) =>
        other.id !== ownId &&
        other.documentType === document?.documentType &&
        other.documentNumber === document.documentNumber,
    ),
  };
}
