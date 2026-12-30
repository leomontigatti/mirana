import { CircleStopIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";

import { DialogQuestion, useDialogQuestion } from "#/components/dialog-question.tsx";
import { schemaProblems } from "#/components/form-problems.ts";
import { SaveForm } from "#/components/save-form.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Checkbox, CheckboxGroup } from "#/components/ui/checkbox.tsx";
import { DateInput, TimeInput } from "#/components/ui/date-time-input.tsx";
import { useDialogForm } from "#/components/ui/dialog-form.ts";
import { Dialog, DialogContent, DialogHeader } from "#/components/ui/dialog.tsx";
import { Field, FieldSet } from "#/components/ui/field.tsx";
import { Select } from "#/components/ui/select.tsx";
import { useInPlace } from "#/hooks/use-in-place.ts";
import { useRefresh } from "#/hooks/use-refresh.ts";
import { useSave } from "#/hooks/use-save.ts";
import type { Problems } from "#/hooks/use-save.ts";
import { useToastAction } from "#/hooks/use-toast-action.ts";
import { changedMeanwhile, isListStale } from "#/lib/changed-meanwhile.ts";
import { practiceTimeZone } from "#/lib/dates.ts";
import {
  scheduleChangeSchema,
  scheduleInputSchema,
  scheduleState,
  today,
  weekdayLabels,
  weekdaysLabel,
} from "#/lib/schedules.ts";
import type { RoomOption, Schedule } from "#/organization/schedules.ts";
import {
  addSchedule,
  editSchedule,
  getSchedules,
  removeSchedule,
} from "#/server/schedules.functions.ts";

import { EndSchedule } from "#/routes/_app/horarios/-end-schedule.tsx";
import { collisionText, scheduleRefusals } from "#/routes/_app/horarios/-refusals.ts";

interface Edited {
  practitionerId: string;
  rooms: RoomOption[];
  /** As listed, and not ended, or `null` for a new one. */
  schedule: Schedule | null;
}

/** A schedule: when and where it is, and `Terminar`, or `Eliminar` before it starts. */
export const ScheduleDialog = ({
  open,
  onOpenChange,
  ...edited
}: Edited & { open: boolean; onOpenChange: (open: boolean) => void }) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent>
      <ScheduleForm key={edited.schedule?.id} {...edited} onClose={() => onOpenChange(false)} />
    </DialogContent>
  </Dialog>
);

const weekdays = [...weekdayLabels].map(([day, label]) => ({ value: String(day), label }));

const texts = {
  startTime: "Revisá la hora.",
  endTime: "Revisá la hora.",
  date: "Revisá la fecha.",
  lastDate: "Revisá la fecha.",
  endBeforeStart: "Tiene que ser después del inicio.",
  lastBeforeFirst: "Es anterior al inicio.",
};

const newValues = {
  weekdays: Array<string>(),
  startTime: "",
  endTime: "",
  roomId: "",
  date: "",
  lastDate: "",
};

type Values = typeof newValues;

/** A schedule's own, but for the date: what is changed applies from then on. */
const valuesOf = (schedule: Schedule): Values => ({
  weekdays: schedule.weekdays.map(String),
  startTime: schedule.startTime,
  endTime: schedule.endTime,
  roomId: schedule.roomId,
  date: scheduleState(schedule, today(practiceTimeZone)).changeFrom,
  lastDate: schedule.lastDate ?? "",
});

/** What is saved of `values`, or why it cannot be. */
function readValues({ practitionerId, schedule }: Omit<Edited, "rooms">, values: Values) {
  const { date, ...rest } = values;
  const fields = {
    ...rest,
    weekdays: rest.weekdays.map(Number),
    lastDate: rest.lastDate || null,
  };
  // The date has one name in the form and another in each schema.
  const wrong = (problems: Map<string, string>, name: "firstDate" | "from") =>
    new Map([...problems].map(([field, text]) => [field === name ? "date" : field, text]));
  if (schedule) {
    const data = { ...fields, scheduleId: schedule.id, from: date };
    return {
      wrong: wrong(
        schemaProblems(scheduleChangeSchema, data, { ...texts, from: texts.date }),
        "from",
      ),
      save: async () => {
        const now = await getSchedules({ data: { practitionerId } });
        return now.ok ? (changedMeanwhile(schedule, now.schedules) ?? editSchedule({ data })) : now;
      },
    };
  }
  const data = { ...fields, practitionerId, firstDate: date };
  return {
    wrong: wrong(
      schemaProblems(scheduleInputSchema, data, { ...texts, firstDate: texts.date }),
      "firstDate",
    ),
    save: () => addSchedule({ data }),
  };
}

function ScheduleForm(props: Edited & { onClose: () => void }) {
  const { practitionerId, rooms, schedule, onClose } = props;
  const refresh = useRefresh();
  const [opened] = useState(() => (schedule ? valuesOf(schedule) : newValues));
  const [values, setValues] = useState(opened);
  const saving = useSave("schedule-save", scheduleRefusals, collisionText);
  const removing = useToastAction("schedule-remove", scheduleRefusals);
  const { question, ask, drop } = useDialogQuestion();
  const ending = useInPlace<Schedule>();
  const leave = useDialogForm({ values, isSaving: saving.isSaving || removing.isRunning });
  const isChanged = JSON.stringify(values) !== JSON.stringify(opened);

  const done = async () => {
    await refresh();
    onClose();
  };

  function submit() {
    const { wrong, save } = readValues({ practitionerId, schedule }, values);
    if (wrong.size > 0) {
      saving.setProblems(wrong);
    } else if (isChanged) {
      void saving.save(async () => {
        const answer = await save();
        if (!answer.ok && isListStale(answer.reason)) {
          // The list shows it as it is now, to open it again.
          await refresh();
        }
        return answer;
      }, done);
    } else {
      onClose();
    }
  }

  async function remove(listed: Schedule) {
    const now = await getSchedules({ data: { practitionerId } });
    return now.ok
      ? (changedMeanwhile(listed, now.schedules) ??
          removeSchedule({ data: { scheduleId: listed.id } }))
      : now;
  }

  const askToRemove = (listed: Schedule) =>
    ask({
      title: "¿Eliminar este horario?",
      description:
        "El horario se borra y no se puede recuperar. Si tiene turnos, salvo sobreturnos, pasan a Turnos a reprogramar.",
      confirmLabel: "Eliminar",
      onConfirm: async () => {
        const isGone = await removing.run(() => remove(listed), done);
        // Once it is gone the question stays as it is while the dialog closes.
        if (!isGone) {
          drop();
        }
      },
    });

  return (
    <DialogQuestion question={question} onCancel={drop}>
      {/* Hidden, not taken away: it keeps what was written. */}
      <div className={ending.shown ? "hidden" : "contents"}>
        <DialogHeader
          title={
            schedule
              ? `${weekdaysLabel(schedule.weekdays)}, ${schedule.startTime} a ${schedule.endTime}`
              : "Nuevo horario"
          }
        />
        <SaveForm
          problems={saving.problems}
          isSaving={saving.isSaving}
          submitLabel={schedule ? "Guardar cambios" : "Crear horario"}
          onSubmit={submit}
          onCancel={() => leave(onClose)}
          aside={
            schedule && (
              <EndOrRemove
                schedule={schedule}
                disabled={saving.isSaving}
                onEnd={ending.show}
                onRemove={askToRemove}
              />
            )
          }
        >
          <ScheduleFields
            values={values}
            onChange={(next) => setValues((held) => ({ ...held, ...next }))}
            problems={saving.problems}
            rooms={offeredRooms(rooms, schedule)}
            dateLabel={schedule ? "El cambio rige desde" : "Desde"}
          />
        </SaveForm>
      </div>
      {ending.shown && (
        <EndSchedule
          practitionerId={practitionerId}
          schedule={ending.shown}
          losesChanges={isChanged}
          onBack={ending.back}
          onDone={done}
        />
      )}
    </DialogQuestion>
  );
}

/** One that has started keeps its record, so it ends on a day; before that it can go. */
function EndOrRemove(props: {
  schedule: Schedule;
  disabled: boolean;
  onEnd: (schedule: Schedule) => void;
  onRemove: (schedule: Schedule) => void;
}) {
  const { schedule, disabled } = props;
  return scheduleState(schedule, today(practiceTimeZone)).started ? (
    <Button variant="outline" disabled={disabled} onClick={() => props.onEnd(schedule)}>
      <CircleStopIcon aria-hidden="true" /> Terminar
    </Button>
  ) : (
    <Button variant="destructive" disabled={disabled} onClick={() => props.onRemove(schedule)}>
      <Trash2Icon aria-hidden="true" /> Eliminar
    </Button>
  );
}

/** The active rooms, and the schedule's own when it was archived since. */
function offeredRooms(rooms: RoomOption[], schedule: Schedule | null): RoomOption[] {
  return schedule && !rooms.some(({ id }) => id === schedule.roomId)
    ? [{ id: schedule.roomId, name: schedule.roomName }, ...rooms]
    : rooms;
}

function ScheduleFields(props: {
  values: Values;
  onChange: (next: Partial<Values>) => void;
  problems: Problems;
  rooms: RoomOption[];
  dateLabel: string;
}) {
  const { values, onChange, problems } = props;
  const picked = problems.get("weekdays");
  return (
    <>
      <FieldSet legend="Días" problem={picked}>
        <CheckboxGroup
          value={values.weekdays}
          onValueChange={(days) => onChange({ weekdays: [...days].toSorted() })}
          className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3"
        >
          {weekdays.map(({ value, label }) => (
            <Checkbox key={value} value={value} aria-invalid={picked !== undefined || undefined}>
              {label}
            </Checkbox>
          ))}
        </CheckboxGroup>
      </FieldSet>
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <Field label="Inicio" problem={problems.get("startTime")}>
          <TimeInput
            value={values.startTime}
            onValueChange={(startTime) => onChange({ startTime })}
          />
        </Field>
        <Field label="Fin" problem={problems.get("endTime")}>
          <TimeInput value={values.endTime} onValueChange={(endTime) => onChange({ endTime })} />
        </Field>
      </div>
      <Field label="Consultorio" problem={problems.get("roomId")}>
        <Select
          options={props.rooms.map(({ id, name }) => ({ value: id, label: name }))}
          value={values.roomId}
          placeholder="Elegí un consultorio"
          onValueChange={(roomId) => onChange({ roomId })}
        />
      </Field>
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <Field label={props.dateLabel} problem={problems.get("date")}>
          <DateInput value={values.date} onValueChange={(date) => onChange({ date })} />
        </Field>
        <Field label="Hasta" optional problem={problems.get("lastDate")}>
          <DateInput value={values.lastDate} onValueChange={(lastDate) => onChange({ lastDate })} />
        </Field>
      </div>
    </>
  );
}
