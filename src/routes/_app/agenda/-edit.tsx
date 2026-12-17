import { useRouter } from "@tanstack/react-router";
import { useState } from "react";

import { useAppForm } from "#/components/app-form.tsx";
import { FormDialog, refusalAction } from "#/components/form-dialog.tsx";
import { fieldProblems, messageIn } from "#/components/form-problems.ts";
import type { FieldProblem } from "#/components/form-problems.ts";
import { serverAnswer, shownPath } from "#/components/save-failure.ts";
import {
  appointmentUpdateSchema,
  isActiveStatus,
  receptionNoteMaxLength,
} from "#/lib/appointments.ts";
import { saveAppointment } from "#/server/appointments.functions.ts";

import { WithAppointment, appointmentLine } from "#/routes/_app/agenda/-appointment-record.tsx";
import type {
  AppointmentDialogProps,
  LoadedAppointment,
} from "#/routes/_app/agenda/-appointment-record.tsx";
import { roomFullMessage } from "#/routes/_app/agenda/-booking.tsx";

// `Editar turno`: an appointment's own fields, saved together: its room, another
// of its office at the same time, while it holds its time, and its reception note.

const refusalMessages = {
  unauthenticated: "Tu sesión terminó. Ingresá de nuevo.",
  forbidden: "Solo recepción, un administrador o el propio profesional pueden cambiar el turno.",
  mustChangePassword: "Elegí una contraseña nueva para continuar.",
  invalidInput: "Revisá los datos ingresados.",
  notFound: "No encontramos ese turno, o ya no ocupa su horario: volvé a abrirlo.",
  practitionerInactive: "Ese profesional está archivado.",
  roomInactive: "Ese consultorio está archivado.",
};

const fieldMessages = {
  roomId: "Elegí un consultorio.",
  receptionNote: `La nota de recepción puede tener hasta ${receptionNoteMaxLength} caracteres.`,
};

type SaveResult = Awaited<ReturnType<typeof saveAppointment>>;

/** What a refusal says, under the room when it is about the room. */
function refusalOf(result: Exclude<SaveResult, { ok: true }>): FieldProblem {
  if (result.reason === "roomFull") {
    return { field: "roomId", message: roomFullMessage(result.occupants) };
  }
  return {
    field: result.reason === "roomInactive" ? "roomId" : "",
    message: refusalMessages[result.reason],
  };
}

export function EditDialog(props: AppointmentDialogProps) {
  return (
    <WithAppointment {...props} title="Editar turno">
      {(loaded) => <EditForm {...props} loaded={loaded} />}
    </WithAppointment>
  );
}

function EditForm(props: AppointmentDialogProps & { loaded: LoadedAppointment }) {
  const { dialog } = props;
  const { office } = props.loaded;
  // As it opened: read again meanwhile, its room may be one someone else moved it to.
  const [appointment] = useState(props.loaded.appointment);
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [refusal, setRefusal] = useState<FieldProblem | null>(null);
  const form = useAppForm({
    defaultValues: { roomId: appointment.roomId, receptionNote: appointment.receptionNote ?? "" },
    onSubmit: async ({ value }) => {
      const input = appointmentUpdateSchema.safeParse(
        {
          appointmentId: appointment.id,
          // A room the user did not change is not sent: someone may have moved it since.
          roomId: value.roomId === appointment.roomId ? undefined : value.roomId,
          receptionNote: value.receptionNote,
        },
        { reportInput: true },
      );
      if (!input.success) {
        dialog.showProblems(fieldProblems(input.error.issues, messageIn(fieldMessages)));
        return;
      }
      setPending(true);
      const result = await serverAnswer("appointment-edit", shownPath(router), () =>
        saveAppointment({ data: input.data }),
      );
      setPending(false);
      if (!result) {
        return;
      }
      if (result.ok) {
        dialog.hide();
        props.onDone();
      } else {
        setRefusal(refusalOf(result));
      }
    },
  });
  return (
    <FormDialog
      dialog={dialog}
      form={form}
      action={refusalAction(pending, refusal, () => setRefusal(null))}
      title="Editar turno"
      description={appointmentLine(appointment)}
      submitLabel="Guardar"
    >
      {/* Only an appointment that holds its time moves to another room. */}
      {isActiveStatus(appointment.status) && (
        <form.AppField name="roomId">
          {(field) => (
            <field.SelectField
              label="Consultorio"
              required
              options={office.rooms.map((room) => ({ value: room.id, label: room.name }))}
            />
          )}
        </form.AppField>
      )}
      <form.AppField name="receptionNote">
        {(field) => (
          <field.TextField
            label="Nota de recepción"
            optional
            hint="La información clínica va en la historia clínica, no acá."
            placeholder="Por ejemplo: trae radiografías"
            maxLength={receptionNoteMaxLength}
          />
        )}
      </form.AppField>
    </FormDialog>
  );
}
