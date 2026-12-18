import { tz } from "@date-fns/tz";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useStore } from "@tanstack/react-form";
import { format } from "date-fns";
import { useState } from "react";

import { useAppForm } from "#/components/app-form.tsx";
import { fieldProblems, messageIn } from "#/components/form-problems.ts";
import type { FieldProblem } from "#/components/form-problems.ts";
import { FormDialog, refusalAction } from "#/components/form-dialog.tsx";
import { serverAnswer, shownPath } from "#/components/save-failure.ts";
import { rescheduleRequestOf } from "#/lib/booking-draft.ts";
import type { BookingWarning, RescheduleValues } from "#/lib/booking-draft.ts";
import { moveAppointment } from "#/server/appointments.functions.ts";

import { WithAppointment, appointmentLine } from "#/routes/_app/agenda/-appointment-record.tsx";
import type {
  AppointmentDialogProps,
  LoadedAppointment,
} from "#/routes/_app/agenda/-appointment-record.tsx";
import { PatientWarnings, durationMessage } from "#/routes/_app/agenda/-booking.tsx";
import { WeekStartPicker } from "#/routes/_app/agenda/-week-start-picker.tsx";
import { practiceTimeZone } from "#/lib/dates.ts";

// Rescheduling an appointment through the free-times picker: a new free time
// of the same practitioner, a week from a date, which brings its schedule's
// room and office. The appointment's own time counts as free.

const refusalMessages = {
  unauthenticated: "Tu sesión terminó. Ingresá de nuevo.",
  forbidden: "Solo recepción, un administrador o el propio profesional pueden reprogramar.",
  mustChangePassword: "Elegí una contraseña nueva para continuar.",
  invalidInput: "Revisá la duración.",
  notFound: "Solo se reprograma un turno reservado o confirmado.",
  practitionerInactive: "Ese profesional está archivado. Un administrador puede restaurarlo.",
  patientInactive: "Ese paciente está archivado. Un administrador puede restaurarlo.",
  medicalServiceInactive: "Esa prestación está archivada.",
  notFree: "Ese horario ya no está libre para esa duración. Elegí otro.",
  roomRequired: "Ese horario está fuera de los horarios del profesional.",
  timeOff: "El profesional no atiende a esa hora: tiene una ausencia cargada.",
  closed: "La sede está cerrada a esa hora.",
  past: "Esa hora ya pasó. Elegí una que no haya pasado.",
  roomInactive: "Ese consultorio está archivado.",
  roomFull: "Ese consultorio no tiene lugar a esa hora.",
};

type RefusalReason = keyof typeof refusalMessages;

/** The refusals about no field: who or what is inactive, or the request itself. */
const generalRefusals: readonly RefusalReason[] = [
  "unauthenticated",
  "forbidden",
  "mustChangePassword",
  "notFound",
  "practitionerInactive",
  "patientInactive",
  "medicalServiceInactive",
];

function refusalOf(reason: RefusalReason): FieldProblem {
  if (reason === "invalidInput") {
    return { field: "durationMinutes", message: refusalMessages.invalidInput };
  }
  return {
    field: generalRefusals.includes(reason) ? "" : "start",
    message: refusalMessages[reason],
  };
}

/** What the last attempt answered: warnings to confirm past, or a refusal. */
interface Answer {
  warnings: BookingWarning[] | null;
  refusal: FieldProblem | null;
}

const noAnswer: Answer = { warnings: null, refusal: null };

/** What the form's check refused, under each field. */
function problemsOf(issues: Parameters<typeof fieldProblems>[0], values: RescheduleValues) {
  return fieldProblems(
    issues,
    messageIn({
      start: "Elegí un horario libre.",
      durationMinutes: durationMessage(values.durationMinutes),
    }),
  );
}

/** The appointment's own duration, and its free times from its own day, nothing picked yet. */
function initialValues({ appointment }: LoadedAppointment): RescheduleValues {
  return {
    durationMinutes: String((+appointment.end - +appointment.start) / 60_000),
    freeFrom: format(appointment.start, "yyyy-MM-dd", { in: tz(practiceTimeZone) }),
    start: null,
  };
}

/** Where the reschedule's form lives: it shows the form's problems and closes once done. */
interface RescheduleHost {
  showProblems: (problems: FieldProblem[]) => void;
  clearProblems: () => void;
  done: () => void;
}

/** The reschedule's form, its last answer and its submit. */
function useReschedule(loaded: LoadedAppointment, host: RescheduleHost) {
  const { appointment } = loaded;
  const queryClient = useQueryClient();
  const router = useRouter();
  const [answer, setAnswer] = useState<Answer>(noAnswer);
  const [pending, setPending] = useState(false);

  async function reschedule(values: RescheduleValues, confirmWarnings: boolean) {
    host.clearProblems();
    setAnswer(noAnswer);
    const request = rescheduleRequestOf(values, appointment.id);
    if (!request.success) {
      host.showProblems(problemsOf(request.error.issues, values));
      return;
    }
    setPending(true);
    const result = await serverAnswer("reschedule", shownPath(router), () =>
      moveAppointment({ data: { ...request.data, confirmWarnings } }),
    );
    setPending(false);
    if (!result) {
      return;
    }
    if (result.ok) {
      host.done();
    } else {
      await settle(result);
    }
  }

  async function settle(
    refusal: Exclude<Awaited<ReturnType<typeof moveAppointment>>, { ok: true }>,
  ) {
    if (refusal.reason === "patientWarning") {
      setAnswer({ warnings: refusal.warnings, refusal: null });
      return;
    }
    // A refusal drops the pick, and the picker reloads the free times.
    form.setFieldValue("start", null);
    setAnswer({ warnings: null, refusal: refusalOf(refusal.reason) });
    await queryClient.invalidateQueries({ queryKey: ["freeTimes"] });
  }

  const form = useAppForm({
    defaultValues: initialValues(loaded),
    // A warning confirmed after a change would move it where it never warned about.
    // A refusal stays until the next submit.
    listeners: { onChange: () => setAnswer((last) => ({ ...last, warnings: null })) },
    onSubmit: ({ value }) => reschedule(value, false),
  });
  return {
    form,
    appointment,
    answer,
    pending,
    clearAnswer: () => setAnswer(noAnswer),
    confirm: () => void reschedule(form.state.values, true),
  };
}

type Reschedule = ReturnType<typeof useReschedule>;

/**
 * The week of free times from the appointment's own week, for its
 * own duration, and the patient's warnings to confirm past.
 */
function RescheduleFields({ reschedule }: { reschedule: Reschedule }) {
  const { form, appointment } = reschedule;
  const values = useStore(form.store, (state) => state.values);
  return (
    <>
      <form.Field name="start">
        {(field) => (
          <WeekStartPicker
            practitionerId={appointment.practitionerId}
            durationMinutes={values.durationMinutes}
            appointmentId={appointment.id}
            fromDate={values.freeFrom}
            picked={field.state.value}
            onPick={field.handleChange}
          />
        )}
      </form.Field>
      <PatientWarnings
        warnings={reschedule.answer.warnings}
        pending={reschedule.pending}
        onConfirm={reschedule.confirm}
        confirmLabel="Reprogramar igual"
      />
    </>
  );
}

/** `Reprogramar`, over the calendar or the `A reprogramar` list. Rendered while `dialog` is `mounted`. */
export function RescheduleDialog(props: AppointmentDialogProps) {
  return (
    <WithAppointment {...props} title="Reprogramar turno">
      {(loaded) => <RescheduleForm {...props} loaded={loaded} />}
    </WithAppointment>
  );
}

function RescheduleForm(props: AppointmentDialogProps & { loaded: LoadedAppointment }) {
  const { dialog } = props;
  const reschedule = useReschedule(props.loaded, {
    showProblems: (problems) => dialog.showProblems(problems),
    clearProblems: () => dialog.clearProblems(),
    done: () => {
      dialog.hide();
      props.onDone();
    },
  });
  return (
    <FormDialog
      dialog={dialog}
      form={reschedule.form}
      action={refusalAction(reschedule.pending, reschedule.answer.refusal, reschedule.clearAnswer)}
      title="Reprogramar turno"
      description={appointmentLine(props.loaded.appointment)}
      submitLabel="Reprogramar"
      wide
    >
      <RescheduleFields reschedule={reschedule} />
    </FormDialog>
  );
}
