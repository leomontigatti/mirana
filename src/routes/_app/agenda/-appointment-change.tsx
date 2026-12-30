import type { ComponentType } from "react";

import { Dialog, DialogContent } from "#/components/ui/dialog.tsx";
import { useReadDialog } from "#/hooks/use-read-dialog.ts";
import { getAppointmentRecord } from "#/server/appointments.functions.ts";

import type { ChangeFormProps } from "#/routes/_app/agenda/-appointment-line.ts";
import { appointmentRefusals } from "#/routes/_app/agenda/-booking-request.ts";
import { CancelForm } from "#/routes/_app/agenda/-cancel.tsx";
import { EditForm } from "#/routes/_app/agenda/-edit.tsx";
import { RescheduleForm } from "#/routes/_app/agenda/-reschedule.tsx";

// `Editar turno`, `Reprogramar turno` and `Cancelar turno`, opened from the
// calendar, the `A reprogramar` list or a patient's page.

export type AppointmentChange = "edit" | "reschedule" | "cancel";

const forms: Record<AppointmentChange, ComponentType<ChangeFormProps>> = {
  edit: EditForm,
  reschedule: RescheduleForm,
  cancel: CancelForm,
};

const refusals = {
  ...appointmentRefusals,
  invalidInput: { text: "No encontramos ese turno." },
  notFound: { text: "No encontramos ese turno." },
};

/** An appointment's change: its form starts from what the appointment holds as it opens. */
export const useAppointmentChange = () =>
  useReadDialog(
    "appointment-open",
    refusals,
    ({ appointmentId }: { change: AppointmentChange; appointmentId: string }) =>
      getAppointmentRecord({ data: { appointmentId } }),
  );

export function AppointmentChangeDialog(props: {
  change: ReturnType<typeof useAppointmentChange>;
}) {
  const { shown, held } = props.change;
  const Form = held && forms[held.asked.change];
  return (
    <Dialog {...shown}>
      <DialogContent size={held?.asked.change === "reschedule" ? "wide" : "normal"}>
        {Form && (
          <Form key={held.opening} loaded={held.read} onClose={() => shown.onOpenChange(false)} />
        )}
      </DialogContent>
    </Dialog>
  );
}
