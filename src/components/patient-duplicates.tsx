import { Link } from "@tanstack/react-router";

import { Alert, AlertAction, AlertDescription, AlertTitle } from "#/components/shadcn/alert.tsx";
import { ArchivedBadge } from "#/components/admin-form.tsx";
import { Button } from "#/components/shadcn/button.tsx";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "#/components/shadcn/dialog.tsx";
import { documentLabel, patientName } from "#/lib/patients.ts";
import { formatLocalDate } from "#/lib/dates.ts";
import { listedInFull } from "#/organization/patients.ts";
import type { DuplicateMatch } from "#/organization/patient-duplicate-matches.ts";
import type { DuplicateCandidate, PatientIdentity } from "#/organization/patients.ts";

// The duplicate check as the registration and edit forms show it: a document
// another patient has is an error naming them; a likely duplicate opens a
// warning that offers that patient, or saves anyway.

/** The refusal of a document another patient has, with a link to them as its action. */
export function DocumentTakenAlert({ holder }: { holder: PatientIdentity | null }) {
  if (!holder) {
    return null;
  }
  return (
    <Alert variant="destructive">
      <AlertTitle>Ya existe un paciente con este documento</AlertTitle>
      <AlertDescription>
        {patientName(holder)} tiene el mismo tipo y número de documento.
      </AlertDescription>
      <AlertAction>
        <Button
          size="sm"
          variant="link"
          nativeButton={false}
          render={<Link to="/pacientes/$patientId" params={{ patientId: holder.id }} />}
        >
          Ver paciente
        </Button>
      </AlertAction>
    </Alert>
  );
}

const matchLabels: Record<DuplicateMatch, string> = {
  phone: "Mismo teléfono",
  nameAndBirthDate: "Mismo nombre y fecha de nacimiento",
  name: "Mismo nombre",
};

/**
 * What tells the candidate apart, and why they matched: their phone and birth
 * date when the user sees them in full, their document when not.
 */
function candidateDetails({ patient, matches }: DuplicateCandidate): string {
  const details = listedInFull(patient)
    ? [patient.phone, patient.birthDate && formatLocalDate(patient.birthDate)]
    : [documentLabel(patient)];
  return [...details, ...matches.map((match) => matchLabels[match])].filter(Boolean).join(" · ");
}

function CandidateRow(props: {
  candidate: DuplicateCandidate;
  onUse: (patient: PatientIdentity) => void;
}) {
  const { patient } = props.candidate;
  return (
    <li className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex flex-col gap-1">
        <span className="flex items-center gap-2 font-medium">
          {patientName(patient)}
          {listedInFull(patient) && !patient.active && <ArchivedBadge active={false} ending="o" />}
        </span>
        <span className="text-muted-foreground text-sm">{candidateDetails(props.candidate)}</span>
      </div>
      <Button variant="outline" size="sm" onClick={() => props.onUse(patient)}>
        Usar este paciente
      </Button>
    </li>
  );
}

/**
 * The warning of a likely duplicate: open while there are `candidates`. The
 * user picks one of them, or confirms to save anyway.
 */
export function DuplicateWarning(props: {
  candidates: DuplicateCandidate[];
  confirmLabel: string;
  pending: boolean;
  onUse: (patient: PatientIdentity) => void;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Dialog
      open={props.candidates.length > 0}
      onOpenChange={(open) => {
        if (!open) {
          props.onCancel();
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>¿Ya está registrado?</DialogTitle>
          <DialogDescription>
            Estos pacientes podrían ser la misma persona. Usá uno de ellos, o guardá igual si es
            otra persona, como un hermano que comparte el teléfono.
          </DialogDescription>
        </DialogHeader>
        <ul className="flex flex-col gap-4">
          {props.candidates.map((candidate) => (
            <CandidateRow key={candidate.patient.id} candidate={candidate} onUse={props.onUse} />
          ))}
        </ul>
        <DialogFooter>
          <Button variant="ghost" onClick={props.onCancel}>
            Cancelar
          </Button>
          <Button disabled={props.pending} onClick={props.onConfirm}>
            {props.confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
