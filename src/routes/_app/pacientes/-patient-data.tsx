import { PatientDialog } from "#/components/patient-dialog.tsx";
import { RecipientMark } from "#/components/recipient-mark.tsx";
import { Facts } from "#/components/ui/facts.tsx";
import { RecordCard } from "#/components/ui/record-card.tsx";
import { EditButton } from "#/components/ui/record-page.tsx";
import { useDialog } from "#/hooks/use-dialog.ts";
import { formatPhone } from "#/lib/argentine-phone.ts";
import { formatLocalDate } from "#/lib/dates.ts";
import { documentLabel } from "#/lib/patients.ts";
import type { Patient, PatientIdentity } from "#/organization/patients.ts";

/** What the practice knows of them; `toGuardian` when the messages go to a guardian, whose row marks it instead. */
export function PatientData(props: {
  patient: Patient;
  toGuardian: boolean;
  onPick: (patient: PatientIdentity) => void;
}) {
  const { patient } = props;
  const editing = useDialog();
  return (
    <RecordCard title="Datos" action={<EditButton onClick={editing.show} />}>
      <Facts
        facts={[
          {
            label: "Teléfono",
            value: (
              <span className="flex items-center gap-1.5">
                {formatPhone(patient.phone)}
                {!props.toGuardian && <RecipientMark on={patient.whatsappConsent} />}
              </span>
            ),
          },
          { label: "Documento", value: documentLabel(patient) },
          {
            label: "Fecha de nacimiento",
            value: patient.birthDate && formatLocalDate(patient.birthDate),
          },
          { label: "Apodo", value: patient.chosenName, missing: "Ninguno" },
          // Everywhere else they go by the other one.
          ...(patient.chosenName
            ? [
                {
                  label: "Nombre completo",
                  value: `${patient.firstName} ${patient.lastName}`,
                  wide: true,
                },
              ]
            : []),
          { label: "Domicilio", value: patient.address, wide: true },
        ]}
      />
      <PatientDialog patient={patient} onPick={props.onPick} {...editing.shown} />
    </RecordCard>
  );
}

/**
 * The same of a patient the viewer does not edit: their name, in the page's heading, and document are
 * all they see; and who sees the rest.
 */
export const IdentityData = ({ patient }: { patient: PatientIdentity }) => (
  <RecordCard title="Datos">
    <div className="flex flex-col gap-3">
      <Facts facts={[{ label: "Documento", value: documentLabel(patient) }]} />
      <p className="text-muted-foreground">Solo sus editores ven el resto de sus datos.</p>
    </div>
  </RecordCard>
);
