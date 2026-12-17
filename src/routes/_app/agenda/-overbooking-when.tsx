import { skipToken, useQuery } from "@tanstack/react-query";
import { useRouteContext } from "@tanstack/react-router";
import { useState } from "react";

import { isLocalDate } from "#/components/date-time-text.ts";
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

import type { Booking } from "#/routes/_app/agenda/-booking.tsx";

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
      ? "Tiene una ausencia todo el día."
      : "La sede está cerrada ese día.";
  }
  const hours = hoursOn(working, date).map(({ start, end }) => `de ${start} a ${end}`);
  return hours.length === 0
    ? "No atiende ese día."
    : `Atiende ${new Intl.ListFormat("es", { type: "conjunction" }).format(hours)}.`;
}

export function OverbookingWhen(props: {
  booking: Booking;
  values: BookingValues;
  rooms: { id: string; name: string }[];
}) {
  const { values, rooms } = props;
  const { form } = props.booking;
  const todayDate = today(practiceTimeZone);
  const working = useWorkingTime(values.practitionerId, values.date);
  // The calendar turns its months apart from the date typed.
  const [shownMonth, setShownMonth] = useState(values.date);
  const shownWorking = useWorkingTime(values.practitionerId, shownMonth);
  const hasTime = typedStart(values) !== null;
  const scheduleRoomId = working ? typedRoomId(values, working) : null;
  const scheduleRoom = rooms.find((room) => room.id === scheduleRoomId);
  const outside = working !== undefined && hasTime && scheduleRoomId === null;
  const isBlocked = (date: string) => {
    const month = date.slice(0, 7) === shownMonth.slice(0, 7) ? shownWorking : working;
    return month !== undefined && dayBlock(month, date) !== null;
  };
  return (
    <>
      <form.AppField name="date">
        {(field) => (
          <field.DateField
            label="Fecha"
            required
            calendar={{
              disabledDate: (date) => date < todayDate || isBlocked(date),
              onMonthShown: setShownMonth,
            }}
          />
        )}
      </form.AppField>
      <form.AppField name="time">
        {(field) => (
          <field.TimeField
            label="Hora"
            required
            hint={working && isLocalDate(values.date) ? hoursHint(working, values.date) : undefined}
          />
        )}
      </form.AppField>
      <form.AppField name="roomId">
        {(field) => (
          <field.SelectField
            label="Consultorio"
            size="full"
            hint={
              outside
                ? "No atiende a esa hora: elegí un consultorio con lugar."
                : "El de su horario, salvo que elijas otro con lugar a esa hora."
            }
            options={[
              { value: "", label: defaultRoomLabel(outside, scheduleRoom?.name) },
              ...rooms.map((room) => ({ value: room.id, label: room.name })),
            ]}
          />
        )}
      </form.AppField>
    </>
  );
}

function defaultRoomLabel(outside: boolean, scheduleRoom: string | undefined): string {
  if (outside) {
    return "Elegí un consultorio";
  }
  return scheduleRoom ? `El de su horario (${scheduleRoom})` : "El de su horario";
}
