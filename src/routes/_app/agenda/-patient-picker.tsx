import type { ComboboxSearch } from "#/components/combobox-fields.tsx";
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

/** The patients the text in the box finds, as the combobox lists them. */
export function usePatientMatches(query: string): ComboboxSearch<PickedPatient> {
  const search = usePatientSearch(query);
  return {
    items: patientSearchMatches(search)?.map(pickedPatient),
    waiting: search.waiting,
    problem: patientSearchProblem(search),
    note: patientSearchMore(search),
  };
}
