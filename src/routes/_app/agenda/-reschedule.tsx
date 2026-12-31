import { tz } from "@date-fns/tz";
import { useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { useState } from "react";

import { fieldProblems, messageIn } from "#/components/form-problems.ts";
import { SaveForm } from "#/components/save-form.tsx";
import { useDialogForm } from "#/components/ui/dialog-form.ts";
import { DialogHeader } from "#/components/ui/dialog.tsx";
import { useInPlace } from "#/hooks/use-in-place.ts";
import { useRefresh } from "#/hooks/use-refresh.ts";
import { useSave } from "#/hooks/use-save.ts";
import { rescheduleRequestOf } from "#/lib/booking-draft.ts";
import type { BookingWarning, RescheduleValues } from "#/lib/booking-draft.ts";
import { practiceTimeZone } from "#/lib/dates.ts";
import { moveAppointment } from "#/server/appointments.functions.ts";

import { appointmentLine } from "#/routes/_app/agenda/-appointment-line.ts";
import type { ChangeFormProps, LoadedAppointment } from "#/routes/_app/agenda/-appointment-line.ts";
import {
  appointmentTexts,
  timeRefusalTexts,
  appointmentRefusals,
} from "#/routes/_app/agenda/-booking-request.ts";
import { SameDayQuestion } from "#/routes/_app/agenda/-same-day-question.tsx";
import { WeekStartPicker } from "#/routes/_app/agenda/-week-start-picker.tsx";

const refusals = {
  ...appointmentRefusals,
  invalidInput: { field: "start", text: appointmentTexts.start },
  notFound: { text: "Solo se reprograma un turno reservado o confirmado." },
  practitionerInactive: {
    text: "Ese profesional está archivado. Un administrador puede restaurarlo.",
  },
  patientInactive: { text: "Ese paciente está archivado. Un administrador puede restaurarlo." },
  medicalServiceInactive: { text: "Esa prestación está archivada." },
  notFree: { field: "start", text: timeRefusalTexts.notFree },
  roomRequired: { field: "start", text: "Está fuera de los horarios del profesional." },
  timeOff: { field: "start", text: timeRefusalTexts.timeOff },
  closed: { field: "start", text: timeRefusalTexts.closed },
  past: { field: "start", text: timeRefusalTexts.past },
  roomInactive: { field: "start", text: "Ese consultorio está archivado." },
  roomFull: { field: "start", text: "El consultorio no tiene lugar a esa hora." },
};

/** The appointment's own duration, and its free times from its own day, nothing picked yet. */
const initialValues = ({ appointment }: LoadedAppointment): RescheduleValues => ({
  durationMinutes: String((+appointment.end - +appointment.start) / 60_000),
  freeFrom: format(appointment.start, "yyyy-MM-dd", { in: tz(practiceTimeZone) }),
  start: null,
});

/** What the form holds, and its save, which can turn into a question. */
function useReschedule({ loaded, onClose }: ChangeFormProps) {
  const { appointment } = loaded;
  const [values, setValues] = useState(() => initialValues(loaded));
  const refresh = useRefresh();
  const queryClient = useQueryClient();
  const { problems, setProblems, isSaving, save } = useSave("reschedule", refusals);
  const warned = useInPlace<BookingWarning[]>();
  const leave = useDialogForm({ values, isSaving });

  function submit(confirmWarnings: boolean) {
    const request = rescheduleRequestOf(values, appointment.id);
    if (!request.success) {
      const wrong = fieldProblems(request.error.issues, messageIn(appointmentTexts));
      // The time is picked, not written: with none, it says what to do.
      setProblems(new Map(wrong.map(() => ["start", appointmentTexts.start])));
      return;
    }
    void save(
      async () => {
        try {
          const sent = await moveAppointment({ data: { ...request.data, confirmWarnings } });
          if ("warnings" in sent) {
            return { ok: true, warnings: sent.warnings };
          }
          if (!sent.ok) {
            // Back to the form before it says what is wrong; the pick goes, and the free times are read again.
            warned.back();
            setValues((held) => ({ ...held, start: null }));
            void queryClient.invalidateQueries({ queryKey: ["freeTimes"] });
          }
          return sent;
        } catch (error) {
          warned.back();
          throw error;
        }
      },
      async ({ warnings }: { ok: true; warnings?: BookingWarning[] }) => {
        if (warnings) {
          warned.show(warnings);
          return;
        }
        await refresh();
        onClose();
      },
    );
  }

  return { appointment, values, setValues, problems, isSaving, warned, submit, leave };
}

/**
 * `Reprogramar turno`: a new free time of the same practitioner, for the
 * appointment's own duration, from its own week, whose own time counts as free.
 */
export function RescheduleForm(props: ChangeFormProps) {
  const form = useReschedule(props);
  const { appointment, values, warned } = form;
  return (
    <>
      {/* Hidden, not taken away: it keeps what was picked. */}
      <div className={warned.shown ? "hidden" : "contents"}>
        <DialogHeader title="Reprogramar turno" description={appointmentLine(appointment)} />
        <SaveForm
          problems={form.problems}
          failedTitle="No se reprogramó"
          isSaving={form.isSaving}
          submitLabel="Reprogramar"
          onSubmit={() => form.submit(false)}
          onCancel={() => form.leave(props.onClose)}
        >
          <WeekStartPicker
            practitionerId={appointment.practitionerId}
            durationMinutes={values.durationMinutes}
            appointmentId={appointment.id}
            fromDate={values.freeFrom}
            picked={values.start}
            problem={form.problems.get("start")}
            onPick={(start) => form.setValues((held) => ({ ...held, start }))}
          />
        </SaveForm>
      </div>
      {warned.shown && (
        <SameDayQuestion
          warnings={warned.shown}
          confirmLabel="Reprogramar igual"
          isSaving={form.isSaving}
          onConfirm={() => form.submit(true)}
          onCancel={warned.back}
        />
      )}
    </>
  );
}
