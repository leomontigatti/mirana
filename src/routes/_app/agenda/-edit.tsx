import { useState } from "react";

import { schemaProblems } from "#/components/form-problems.ts";
import { SaveForm } from "#/components/save-form.tsx";
import { useDialogForm } from "#/components/ui/dialog-form.ts";
import { DialogHeader } from "#/components/ui/dialog.tsx";
import { Field } from "#/components/ui/field.tsx";
import { Select } from "#/components/ui/select.tsx";
import { useRefresh } from "#/hooks/use-refresh.ts";
import { useSave } from "#/hooks/use-save.ts";
import { appointmentUpdateSchema, isActiveStatus } from "#/lib/appointments.ts";
import { getAppointmentRecord, saveAppointment } from "#/server/appointments.functions.ts";

import { appointmentLine } from "#/routes/_app/agenda/-appointment-line.ts";
import type { ChangeFormProps } from "#/routes/_app/agenda/-appointment-line.ts";
import {
  appointmentTexts,
  roomFullText,
  appointmentRefusals,
} from "#/routes/_app/agenda/-booking-request.ts";
import { ReceptionNote } from "#/routes/_app/agenda/-reception-note.tsx";

const refusals = {
  ...appointmentRefusals,
  notFound: { text: "Ese turno ya no ocupa su horario. Volvé a abrirlo." },
  practitionerInactive: { text: "Ese profesional está archivado." },
  roomInactive: { field: "roomId", text: "Ese consultorio está archivado." },
  roomFull: { field: "roomId", text: "No hay lugar a esa hora." },
};

/**
 * `Editar turno`: an appointment's own fields, saved together: its room, another
 * of its office at the same time, while it holds its time, and its reception note.
 */
export function EditForm({ loaded, onClose }: ChangeFormProps) {
  const { appointment, office } = loaded;
  const [opened] = useState({
    roomId: appointment.roomId,
    receptionNote: appointment.receptionNote ?? "",
  });
  const [values, setValues] = useState(opened);
  const refresh = useRefresh();
  const { problems, setProblems, isSaving, save } = useSave(
    "appointment-edit",
    refusals,
    roomFullText,
  );
  const leave = useDialogForm({ values, isSaving });

  function submit() {
    if (JSON.stringify(values) === JSON.stringify(opened)) {
      onClose();
      return;
    }
    const data = {
      appointmentId: appointment.id,
      // A room the user did not change is not sent: someone may have moved it since.
      roomId: values.roomId === opened.roomId ? undefined : values.roomId,
      receptionNote: values.receptionNote,
    };
    const wrong = schemaProblems(appointmentUpdateSchema, data, appointmentTexts);
    if (wrong.size > 0) {
      setProblems(wrong);
      return;
    }
    void save(
      async () => {
        if (values.receptionNote !== opened.receptionNote) {
          return saveAppointment({ data });
        }
        // Nor a note they did not change: the server saves it whole, so it goes as it is now.
        const now = await getAppointmentRecord({ data: { appointmentId: appointment.id } });
        return now.ok
          ? saveAppointment({ data: { ...data, receptionNote: now.appointment.receptionNote } })
          : now;
      },
      async () => {
        await refresh();
        onClose();
      },
    );
  }

  return (
    <>
      <DialogHeader title="Editar turno" description={appointmentLine(appointment)} />
      <SaveForm
        problems={problems}
        isSaving={isSaving}
        submitLabel="Guardar cambios"
        onSubmit={submit}
        onCancel={() => leave(onClose)}
      >
        {/* Only an appointment that holds its time moves to another room. */}
        {isActiveStatus(appointment.status) && (
          <Field label="Consultorio" problem={problems.get("roomId")}>
            <Select
              options={office.rooms.map((room) => ({ value: room.id, label: room.name }))}
              value={values.roomId}
              onValueChange={(roomId) => setValues((held) => ({ ...held, roomId }))}
            />
          </Field>
        )}
        <ReceptionNote
          value={values.receptionNote}
          problem={problems.get("receptionNote")}
          onChange={(receptionNote) => setValues((held) => ({ ...held, receptionNote }))}
        />
      </SaveForm>
    </>
  );
}
