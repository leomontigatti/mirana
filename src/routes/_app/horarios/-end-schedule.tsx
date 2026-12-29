import { useState } from "react";

import { schemaProblems } from "#/components/form-problems.ts";
import { SaveForm } from "#/components/save-form.tsx";
import { DateInput } from "#/components/ui/date-time-input.tsx";
import { useDialogForm } from "#/components/ui/dialog-form.ts";
import { DialogHeader } from "#/components/ui/dialog.tsx";
import { Field } from "#/components/ui/field.tsx";
import { useSave } from "#/hooks/use-save.ts";
import { formatLocalDate, practiceTimeZone } from "#/lib/dates.ts";
import { scheduleEndSchema, scheduleState, today } from "#/lib/schedules.ts";
import type { Schedule } from "#/organization/schedules.ts";
import { finishSchedule } from "#/server/schedules.functions.ts";

import { scheduleRefusals } from "#/routes/_app/horarios/-refusals.ts";

const refusals = {
  ...scheduleRefusals,
  dateInPast: { field: "lastDate", text: "Ya pasó. Elegí ayer o después." },
};

/** The last day of a schedule that has started, asked in its form's place. */
export function EndSchedule(props: {
  schedule: Schedule;
  /** Its form holds changes, which ending it does not save. */
  losesChanges: boolean;
  onBack: () => void;
  onDone: () => Promise<void>;
}) {
  const { schedule } = props;
  const [lastDate, setLastDate] = useState(
    () => scheduleState(schedule, today(practiceTimeZone)).endDefault,
  );
  const { problems, setProblems, isSaving, save } = useSave("schedule-end", refusals);
  useDialogForm({ values: lastDate, isSaving });

  function submit() {
    const data = { scheduleId: schedule.id, lastDate };
    const wrong = schemaProblems(scheduleEndSchema, data, { lastDate: "Revisá la fecha." });
    if (wrong.size === 0 && schedule.lastDate !== null && lastDate > schedule.lastDate) {
      wrong.set("lastDate", `Ya termina el ${formatLocalDate(schedule.lastDate)}.`);
    }
    if (wrong.size > 0) {
      setProblems(wrong);
      return;
    }
    void save(() => finishSchedule({ data }), props.onDone);
  }

  return (
    <>
      <DialogHeader
        title="Terminar horario"
        description={`Los turnos posteriores, salvo sobreturnos, pasan a Turnos a reprogramar.${props.losesChanges ? " Lo que cambiaste en el horario se pierde." : ""}`}
      />
      <SaveForm
        problems={problems}
        failedTitle="No se terminó"
        isSaving={isSaving}
        submitLabel="Terminar horario"
        onSubmit={submit}
        onCancel={props.onBack}
      >
        <Field label="Último día" problem={problems.get("lastDate")}>
          <DateInput value={lastDate} onValueChange={setLastDate} />
        </Field>
      </SaveForm>
    </>
  );
}
