import {
  patientSearchMatches,
  patientSearchMore,
  patientSearchProblem,
} from "#/components/patient-search.ts";
import { usePatientSearch } from "#/components/use-patient-search.ts";
import type { PickedPatient } from "#/lib/booking-draft.ts";
import { documentLabel, patientName } from "#/lib/patients.ts";
import type { PatientIdentity } from "#/organization/patients.ts";

/** A patient as the booking holds them. */
export const pickedPatient = (patient: PatientIdentity): PickedPatient => ({
  id: patient.id,
  name: patientName(patient),
  document: documentLabel(patient),
});

/** The patients the text in the box finds: none for no text, and undefined while they are read. */
export function usePatientMatches(typed: string) {
  const search = usePatientSearch(typed);
  return {
    matches: search.searching ? patientSearchMatches(search)?.map(pickedPatient) : [],
    failure: patientSearchProblem(search),
    note: patientSearchMore(search),
  };
}
