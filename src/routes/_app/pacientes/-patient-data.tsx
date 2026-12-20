import { CakeIcon, IdCardIcon, MapPinIcon, PencilIcon, PhoneIcon, UserIcon } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { FormDialog, refusalAction, useFormDialog } from "#/components/form-dialog.tsx";
import type { FormDialogControl } from "#/components/form-dialog.tsx";
import { fieldProblems } from "#/components/form-problems.ts";
import {
  PatientFields,
  PatientSaveFeedback,
  patientMessage,
  patientRefusals,
  usePatientForm,
  usePatientSave,
} from "#/components/patient-form.tsx";
import { RecipientMark } from "#/components/recipient-mark.tsx";
import { RecordCard } from "#/components/record-card.tsx";
import { Button } from "#/components/ui/button.tsx";
import { formatLocalDate } from "#/lib/dates.ts";
import { documentLabel, patientUpdateSchema } from "#/lib/patients.ts";
import type { DuplicateConfirmation, PatientUpdate } from "#/lib/patients.ts";
import { editPatient } from "#/server/patients.functions.ts";
import type { Patient, PatientIdentity } from "#/organization/patients.ts";

// The patient page's `Datos`: what the practice knows of them, and the dialog
// that edits all of it.

/** `Datos`; `toGuardian` when the messages go to a guardian, whose row marks it instead. */
export function PatientData({ patient, toGuardian }: { patient: Patient; toGuardian: boolean }) {
  const dialog = useFormDialog();
  return (
    <RecordCard
      title="Datos"
      action={
        <Button variant="ghost" size="sm" onClick={() => dialog.show()}>
          <PencilIcon data-icon="inline-start" aria-hidden />
          Editar
        </Button>
      }
    >
      <ul className="flex flex-col gap-3">
        <DataRow icon={IdCardIcon} value={documentLabel(patient)} missing="Sin documento" />
        <DataRow icon={MapPinIcon} value={patient.address} missing="Sin domicilio" />
        <DataRow
          icon={CakeIcon}
          value={patient.birthDate && formatLocalDate(patient.birthDate)}
          missing="Sin fecha de nacimiento"
        />
        <DataRow icon={UserIcon} value={patient.chosenName} missing="Sin apodo" />
        <DataRow
          icon={PhoneIcon}
          value={patient.phone}
          missing="Sin teléfono"
          after={!toGuardian && <RecipientMark on={patient.whatsappConsent} />}
        />
      </ul>
      {dialog.mounted && (
        <PatientEditDialog key={dialog.opening} patient={patient} dialog={dialog} />
      )}
    </RecordCard>
  );
}

/**
 * `Datos` of a patient the viewer does not edit: their document and chosen
 * name, all they see, and who sees the rest.
 */
export function IdentityData({ patient }: { patient: PatientIdentity }) {
  return (
    <RecordCard title="Datos">
      <ul className="flex flex-col gap-3">
        <DataRow icon={IdCardIcon} value={documentLabel(patient)} missing="Sin documento" />
        <DataRow icon={UserIcon} value={patient.chosenName} missing="Sin apodo" />
      </ul>
      <p className="text-muted-foreground mt-3 text-sm">
        Solo sus editores ven el resto de sus datos.
      </p>
    </RecordCard>
  );
}

/** One value of the patient's, after its icon; a missing one in muted text. */
function DataRow(props: {
  icon: LucideIcon;
  value: string | null;
  missing: string;
  after?: ReactNode;
}) {
  const { icon: Icon, value } = props;
  return (
    <li className="flex items-center gap-3 text-sm">
      <Icon className="text-muted-foreground size-4 shrink-0" aria-hidden />
      {value ? (
        <span className="min-w-0 wrap-break-word">{value}</span>
      ) : (
        <span className="text-muted-foreground">{props.missing}</span>
      )}
      {props.after}
    </li>
  );
}

/** The patient's whole form, the document refusal and the duplicate warning included. */
function PatientEditDialog({ patient, dialog }: { patient: Patient; dialog: FormDialogControl }) {
  const navigate = useNavigate();
  const save = usePatientSave(
    (data: PatientUpdate & DuplicateConfirmation) => editPatient({ data }),
    () => dialog.hide(),
  );
  const form = usePatientForm(patient, async (input) => {
    const update = { ...input, patientId: patient.id };
    const parsed = patientUpdateSchema.safeParse(update, { reportInput: true });
    if (!parsed.success) {
      dialog.showProblems(fieldProblems(parsed.error.issues, patientMessage));
      return;
    }
    await save.submit(update);
  });
  const openOther = (other: PatientIdentity) =>
    void navigate({ to: "/pacientes/$patientId", params: { patientId: other.id } });
  return (
    <FormDialog
      dialog={dialog}
      form={form}
      action={refusalAction(save.pending, patientRefusals(save).at(-1), save.dismiss)}
      title="Editar datos"
      description="Los recordatorios y avisos de sus turnos salen al teléfono, salvo que los reciba un responsable."
      submitLabel="Guardar"
      wide
    >
      <PatientSaveFeedback save={save} confirmLabel="Guardar igual" onUse={openOther} />
      <PatientFields form={form} full />
    </FormDialog>
  );
}
