import { useFormAction } from "#/components/admin-form.tsx";
import { useAppForm } from "#/components/app-form.tsx";
import { FormDialog } from "#/components/form-dialog.tsx";
import { fieldProblems, messageIn } from "#/components/form-problems.ts";
import { cancellerLabels } from "#/lib/appointment-statuses.ts";
import {
  appointmentCancellers,
  cancellationReasonMaxLength,
  cancellationSchema,
} from "#/lib/appointments.ts";
import { markAppointmentCancelled } from "#/server/appointments.functions.ts";

import { WithAppointment, appointmentLine } from "#/routes/_app/agenda/-appointment-record.tsx";
import type {
  AppointmentDialogProps,
  LoadedAppointment,
} from "#/routes/_app/agenda/-appointment-record.tsx";
import { statusRefusalMessages } from "#/routes/_app/agenda/-appointment-status.tsx";

// `Cancelar turno`: who cancels, and why if the user says.

const fieldMessages = {
  cancelledBy: "Elegí quién cancela.",
  reason: `El motivo puede tener hasta ${cancellationReasonMaxLength} caracteres.`,
};

export function CancelDialog(props: AppointmentDialogProps) {
  return (
    <WithAppointment {...props} title="Cancelar turno">
      {(loaded) => <CancelForm {...props} loaded={loaded} />}
    </WithAppointment>
  );
}

function CancelForm(props: AppointmentDialogProps & { loaded: LoadedAppointment }) {
  const { dialog, loaded } = props;
  const action = useFormAction(statusRefusalMessages, { invalidInput: "reason" });
  const form = useAppForm({
    defaultValues: { cancelledBy: "patient", reason: "" },
    onSubmit: async ({ value }) => {
      const input = cancellationSchema.safeParse(
        { ...value, appointmentId: loaded.appointment.id },
        { reportInput: true },
      );
      if (!input.success) {
        dialog.showProblems(fieldProblems(input.error.issues, messageIn(fieldMessages)));
        return;
      }
      if (await action.save(() => markAppointmentCancelled({ data: input.data }))) {
        dialog.hide();
        props.onDone();
      }
    },
  });
  return (
    <FormDialog
      dialog={dialog}
      form={form}
      action={action}
      title="Cancelar turno"
      description={appointmentLine(loaded.appointment)}
      submitLabel="Cancelar turno"
      closeLabel="Volver"
    >
      <form.AppField name="cancelledBy">
        {(field) => (
          <field.SelectField
            label="¿Quién cancela?"
            required
            options={appointmentCancellers.map((canceller) => ({
              value: canceller,
              label: cancellerLabels[canceller],
            }))}
          />
        )}
      </form.AppField>
      <form.AppField name="reason">
        {(field) => (
          <field.TextField label="Motivo" optional maxLength={cancellationReasonMaxLength} />
        )}
      </form.AppField>
    </FormDialog>
  );
}
