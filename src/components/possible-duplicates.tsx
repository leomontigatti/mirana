import { useId } from "react";

import { ArchivedBadge } from "#/components/archived.tsx";
import { Button } from "#/components/ui/button.tsx";
import { DialogFooter } from "#/components/ui/dialog.tsx";
import { RecordRow, RecordRows } from "#/components/ui/record-row.tsx";
import { formatPhone } from "#/lib/argentine-phone.ts";
import { formatLocalDate } from "#/lib/dates.ts";
import { documentLabel, patientName } from "#/lib/patients.ts";
import type { DuplicateMatch } from "#/organization/patient-duplicate-matches.ts";
import { listedInFull } from "#/organization/patients.ts";
import type { DuplicateCandidate, PatientIdentity } from "#/organization/patients.ts";

const matchLabels: Record<DuplicateMatch, string> = {
  phone: "Mismo teléfono",
  nameAndBirthDate: "Mismo nombre y fecha de nacimiento",
  name: "Mismo nombre",
};

/** Why they matched, and what tells them apart: only their document when the viewer does not see them in full. */
function detailsOf({ patient, matches }: DuplicateCandidate) {
  const details = listedInFull(patient)
    ? [formatPhone(patient.phone), patient.birthDate && formatLocalDate(patient.birthDate)]
    : [documentLabel(patient)];
  return [...matches.map((match) => matchLabels[match]), ...details].filter(Boolean).join(" · ");
}

/** Asked in the place of a patient's form: whether they are one of the `candidates`, or someone else. */
export function PossibleDuplicates(props: {
  candidates: readonly DuplicateCandidate[];
  confirmLabel: string;
  isSaving: boolean;
  onUse: (patient: PatientIdentity) => void;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { isSaving } = props;
  const id = useId();
  return (
    <div
      role="group"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-description`}
      className="flex flex-col gap-4"
    >
      <div className="flex flex-col gap-2 pr-8">
        <h2 id={`${id}-title`} className="text-base leading-snug font-medium">
          ¿Ya está registrado?
        </h2>
        <p id={`${id}-description`} className="text-muted-foreground">
          Si es la misma persona, abrí su ficha. Si es otra, como un hermano que comparte el
          teléfono, seguí igual.
        </p>
      </div>
      <div inert={isSaving}>
        <RecordRows>
          {props.candidates.map((candidate) => {
            const { patient } = candidate;
            return (
              <RecordRow
                key={patient.id}
                title={patientName(patient)}
                description={detailsOf(candidate)}
                badge={
                  listedInFull(patient) && <ArchivedBadge active={patient.active} ending="o" />
                }
                onOpen={() => props.onUse(patient)}
              />
            );
          })}
        </RecordRows>
      </div>
      <DialogFooter>
        <Button autoFocus variant="outline" disabled={isSaving} onClick={props.onCancel}>
          Cancelar
        </Button>
        <Button pending={isSaving} onClick={props.onConfirm}>
          {props.confirmLabel}
        </Button>
      </DialogFooter>
    </div>
  );
}
