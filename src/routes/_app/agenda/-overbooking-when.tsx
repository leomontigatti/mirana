import { skipToken, useQuery } from "@tanstack/react-query";
import { useRouteContext } from "@tanstack/react-router";
import { useState } from "react";

import { DateInput, TimeInput } from "#/components/ui/date-time-input.tsx";
import { Field } from "#/components/ui/field.tsx";
import { Select } from "#/components/ui/select.tsx";
import { isDate } from "#/components/ui/typed-text.ts";
import type { Problems } from "#/hooks/use-save.ts";
import type { WorkingTime } from "#/lib/availability.ts";
import {
  dayBlock,
  hoursOn,
  typedRoomId,
  typedStart,
  workingMonthQueryOf,
} from "#/lib/booking-draft.ts";
import type { BookingValues } from "#/lib/booking-draft.ts";
import { practiceTimeZone } from "#/lib/dates.ts";
import { today } from "#/lib/schedules.ts";
import { getPractitionerWorkingTime } from "#/server/availability.functions.ts";

// An overbooking's date, time and room. A day already gone, or one a time off
// or a closure takes whole, cannot be picked; any other day can, outside the
// practitioner's schedules too, where the room must be picked.

/** The practitioner's working time in the month of `date`, or in this month while it is half typed. */
export function useWorkingTime(practitionerId: string, date: string): WorkingTime | undefined {
  const { viewer } = useRouteContext({ from: "/_app" });
  const query = workingMonthQueryOf(practitionerId, date, today(practiceTimeZone));
  const { data } = useQuery({
    queryKey: ["workingTime", viewer.organizationId, viewer.userId, query],
    queryFn: query ? () => getPractitionerWorkingTime({ data: query }) : skipToken,
  });
  return data?.ok ? data.workingTime : undefined;
}

/** `Atiende de 09:00 a 13:00 y de 15:00 a 19:00.`, or why not that day. */
function hoursHint(working: WorkingTime, date: string): string {
  const block = dayBlock(working, date);
  if (block) {
    return block === "timeOff"
      ? "Tiene una licencia todo el día."
      : "La sede está cerrada ese día.";
  }
  const hours = hoursOn(working, date).map(({ start, end }) => `de ${start} a ${end}`);
  return hours.length === 0
    ? "No atiende ese día."
    : `Atiende ${new Intl.ListFormat("es", { type: "conjunction" }).format(hours)}.`;
}

export function OverbookingWhen(props: {
  values: BookingValues;
  rooms: { id: string; name: string }[];
  problems: Problems;
  onChange: (next: Partial<BookingValues>) => void;
}) {
  const { values, rooms, problems, onChange } = props;
  const working = useWorkingTime(values.practitionerId, values.date);
  // The calendar turns its months apart from the date typed.
  const [shownMonth, setShownMonth] = useState(values.date);
  const shownWorking = useWorkingTime(values.practitionerId, shownMonth);
  const hasTime = typedStart(values) !== null;
  const scheduleRoomId = working ? typedRoomId(values, working) : null;
  const scheduleRoom = rooms.find((room) => room.id === scheduleRoomId);
  const isOutside = working !== undefined && hasTime && scheduleRoomId === null;
  const isBlocked = (date: string) => {
    const month = date.slice(0, 7) === shownMonth.slice(0, 7) ? shownWorking : working;
    return month !== undefined && dayBlock(month, date) !== null;
  };
  return (
    <>
      <Field label="Fecha" size="half" problem={problems.get("date")}>
        <DateInput
          value={values.date}
          onValueChange={(date) => onChange({ date })}
          calendar={{
            min: today(practiceTimeZone),
            unavailable: isBlocked,
            onMonthChange: (month) => setShownMonth(`${month.slice(0, 7)}-01`),
          }}
        />
      </Field>
      <Field
        label="Hora"
        size="half"
        hint={working && isDate(values.date) ? hoursHint(working, values.date) : undefined}
        problem={problems.get("time")}
      >
        <TimeInput value={values.time} onValueChange={(time) => onChange({ time })} />
      </Field>
      <Field
        label="Consultorio"
        hint={isOutside ? "No atiende a esa hora: elegí un consultorio con lugar." : undefined}
        problem={problems.get("roomId")}
      >
        <Select
          options={[
            { value: "", label: defaultRoomLabel(isOutside, scheduleRoom?.name) },
            ...rooms.map((room) => ({ value: room.id, label: room.name })),
          ]}
          value={values.roomId}
          onValueChange={(roomId) => onChange({ roomId })}
        />
      </Field>
    </>
  );
}

function defaultRoomLabel(isOutside: boolean, scheduleRoom: string | undefined): string {
  if (isOutside) {
    return "Elegí un consultorio";
  }
  return scheduleRoom ? `El de su horario (${scheduleRoom})` : "El de su horario";
}
