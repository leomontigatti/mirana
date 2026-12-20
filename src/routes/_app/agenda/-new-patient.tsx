import { FormDialog, refusalAction } from "#/components/form-dialog.tsx";
import type { FormDialogControl } from "#/components/form-dialog.tsx";
import {
  FirstEditorField,
  PatientFields,
  PatientSaveFeedback,
  patientRefusals,
  usePatientRegistration,
} from "#/components/patient-form.tsx";
import type { PatientIdentity } from "#/organization/patients.ts";

/** The patient's form dialog, as the patient's record edits it, to register one. */
export function NewPatientDialog(props: {
  dialog: FormDialogControl;
  onRegistered: (patient: PatientIdentity) => void;
}) {
  const { dialog } = props;
  const { save, form } = usePatientRegistration(props.onRegistered, (problems) =>
    dialog.showProblems(problems),
  );
  return (
    <FormDialog
      dialog={dialog}
      form={form}
      action={refusalAction(save.pending, patientRefusals(save).at(-1), save.dismiss)}
      title="Nuevo paciente"
      description="Una vez registrado, volvés al turno con el paciente elegido."
      submitLabel="Registrar paciente"
      wide
    >
      <PatientSaveFeedback save={save} confirmLabel="Registrar igual" onUse={props.onRegistered} />
      <PatientFields form={form} full />
      <FirstEditorField form={form} />
    </FormDialog>
  );
}
