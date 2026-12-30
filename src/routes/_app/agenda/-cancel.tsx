import { useState } from "react";

import { schemaProblems } from "#/components/form-problems.ts";
import { SaveForm } from "#/components/save-form.tsx";
import { useDialogForm } from "#/components/ui/dialog-form.ts";
import { DialogHeader } from "#/components/ui/dialog.tsx";
import { Field } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Select } from "#/components/ui/select.tsx";
import { useRefresh } from "#/hooks/use-refresh.ts";
import { useSave } from "#/hooks/use-save.ts";
import { cancellerLabels } from "#/lib/appointment-statuses.ts";
import {
  appointmentCancellers,
  cancellationReasonMaxLength,
  cancellationSchema,
} from "#/lib/appointments.ts";
import { isOneOf } from "#/lib/is-one-of.ts";
import { markAppointmentCancelled } from "#/server/appointments.functions.ts";

import { appointmentLine } from "#/routes/_app/agenda/-appointment-line.ts";
import type { ChangeFormProps } from "#/routes/_app/agenda/-appointment-line.ts";
import { statusRefusals } from "#/routes/_app/agenda/-status-refusals.ts";

/** `Cancelar turno`: who cancels, and why if the user says. */
export function CancelForm({ loaded, onClose }: ChangeFormProps) {
  const [cancelledBy, setCancelledBy] = useState<(typeof appointmentCancellers)[number]>("patient");
  const [reason, setReason] = useState("");
  const refresh = useRefresh();
  const { problems, setProblems, isSaving, save } = useSave("appointment-cancel", statusRefusals);
  const leave = useDialogForm({ values: { cancelledBy, reason }, isSaving });

  function submit() {
    const data = { appointmentId: loaded.appointment.id, cancelledBy, reason };
    const wrong = schemaProblems(cancellationSchema, data);
    if (wrong.size > 0) {
      setProblems(wrong);
      return;
    }
    void save(
      () => markAppointmentCancelled({ data }),
      async () => {
        await refresh();
        onClose();
      },
    );
  }

  return (
    <>
      <DialogHeader title="Cancelar turno" description={appointmentLine(loaded.appointment)} />
      <SaveForm
        problems={problems}
        failedTitle="No se canceló"
        isSaving={isSaving}
        submitLabel="Cancelar turno"
        cancelLabel="Volver"
        onSubmit={submit}
        onCancel={() => leave(onClose)}
      >
        <Field label="¿Quién cancela?" problem={problems.get("cancelledBy")}>
          <Select
            options={appointmentCancellers.map((value) => ({
              value,
              label: cancellerLabels[value],
            }))}
            value={cancelledBy}
            onValueChange={(value) => {
              if (isOneOf(appointmentCancellers, value)) {
                setCancelledBy(value);
              }
            }}
          />
        </Field>
        <Field optional label="Motivo" problem={problems.get("reason")}>
          <Input
            autoComplete="off"
            maxLength={cancellationReasonMaxLength}
            value={reason}
            onValueChange={setReason}
          />
        </Field>
      </SaveForm>
    </>
  );
}
