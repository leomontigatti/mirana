import { documentTypeToSave, personProblems } from "#/components/person-form.ts";
import { phoneFieldValue } from "#/lib/argentine-phone.ts";
import { patientInputSchema } from "#/lib/patients.ts";
import type { PatientInput } from "#/lib/patients.ts";
import { phoneEntryOf } from "#/lib/phones.ts";
import { withEdits } from "#/lib/with-edits.ts";
import type { Patient } from "#/organization/patients.ts";

/** A patient as their form holds them, all of it text; a new one (`null`) empty. */
export const patientValues = (patient: Patient | null) => ({
  firstName: patient?.firstName ?? "",
  lastName: patient?.lastName ?? "",
  phone: phoneFieldValue(patient?.phone ?? null),
  birthDate: patient?.birthDate ?? "",
  documentType: patient?.documentType ?? "",
  documentNumber: patient?.documentNumber ?? "",
  chosenName: patient?.chosenName ?? "",
  address: patient?.address ?? "",
});

export type PatientValues = Record<keyof ReturnType<typeof patientValues>, string>;

/** What the server takes of what the form holds. */
export const patientInputOf = (values: PatientValues): PatientInput => ({
  ...values,
  phone: phoneEntryOf(values.phone),
  documentType: documentTypeToSave(values.documentType),
});

export const patientProblems = (values: PatientValues) =>
  personProblems(patientInputSchema, patientInputOf(values), values);

/**
 * What an edit saves over the patient as they are `now`: what was changed since the form `opened`,
 * the document whole, as its type and its number go together.
 */
export function editedPatient(
  opened: PatientValues,
  written: PatientValues,
  now: PatientValues,
): PatientValues {
  const edited = withEdits(opened, written, now);
  const { documentType, documentNumber } = written;
  const keepsDocument =
    documentType === opened.documentType && documentNumber === opened.documentNumber;
  return keepsDocument ? edited : { ...edited, documentType, documentNumber };
}
