import {
  CalendarDaysIcon,
  CalendarPlusIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  PlusIcon,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { ClientOnly, Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import * as z from "zod";

import { PageHeader } from "#/components/page-header.tsx";
import { Button } from "#/components/ui/button.tsx";
import { DateInput } from "#/components/ui/date-time-input.tsx";
import { EmptyState } from "#/components/ui/empty-state.tsx";
import { IconTooltip } from "#/components/ui/icon-tooltip.tsx";
import { MissingRecord } from "#/components/ui/page-notice.tsx";
import { HeaderButton } from "#/components/ui/record-page.tsx";
import { isDate } from "#/components/ui/typed-text.ts";
import { mondayOf } from "#/lib/appointments.ts";
import { visibleWeekHours } from "#/lib/calendar-layout.ts";
import { formatLocalDate, practiceTimeZone } from "#/lib/dates.ts";
import { loadedOrMissing } from "#/lib/loaded.ts";
import { shiftDate, today, weekdayLabels, weekdayOf } from "#/lib/schedules.ts";
import type { CalendarAppointment, CalendarWeek } from "#/organization/calendar-week.ts";

import {
  AppointmentChangeDialog,
  useAppointmentChange,
} from "#/routes/_app/agenda/-appointment-change.tsx";
import { AppointmentDialog } from "#/routes/_app/agenda/-appointment.tsx";
import { DayColumn, TimeAxis, WeekGridFrame } from "#/routes/_app/agenda/-calendar.tsx";
import type { PickedCell } from "#/routes/_app/agenda/-calendar.tsx";
import { calendarWeekQuery } from "#/routes/_app/agenda/-calendar-query.ts";
import type { CalendarSearch } from "#/routes/_app/agenda/-filter-changes.ts";
import { CalendarFilters } from "#/routes/_app/agenda/-filters.tsx";
import { NewBookingDialog, useNewBooking } from "#/routes/_app/agenda/-new-booking.tsx";

// The calendar (docs/domain/appointments.md § Calendar): one room's week,
// narrowed to a practitioner or a medical service. What is viewed lives in
// the URL; a value that does not parse falls back to its default, this week and
// the room the calendar opens on. The opening's room and practitioner join the
// search the filters extend, so removing the practitioner then means everyone
// rather than opening again.
const searchSchema = z.object({
  consultorio: z.uuid().optional().catch(undefined),
  profesional: z.uuid().optional().catch(undefined),
  prestacion: z.uuid().optional().catch(undefined),
  fecha: z.iso.date().optional().catch(undefined),
  cancelados: z.boolean().optional().catch(undefined),
});

type DatedSearch = CalendarSearch & { fecha: string };

/** What the filters extend: the URL, with the room and practitioner an opening picked. */
function viewedSearch(search: DatedSearch, week: CalendarWeek | null): DatedSearch {
  if (search.consultorio !== undefined || week === null) {
    return search;
  }
  return {
    ...search,
    consultorio: week.room.id,
    profesional: week.filter.practitionerId ?? undefined,
  };
}

export const Route = createFileRoute("/_app/agenda/")({
  head: () => ({ meta: [{ title: "Agenda · mirana" }] }),
  validateSearch: searchSchema,
  loaderDeps: ({ search }) => search,
  loader: async ({ deps, context }) => {
    const date = deps.fecha ?? today(practiceTimeZone);
    const params = {
      roomId: deps.consultorio,
      date,
      practitionerId: deps.profesional,
      medicalServiceId: deps.prestacion,
      includeCancelledAndNoShow: deps.cancelados === true,
    };
    await context.queryClient.fetchQuery(calendarWeekQuery(context.viewer, params));
    return { params, search: { ...deps, fecha: mondayOf(date) } };
  },
  component: Agenda,
});

function Agenda() {
  const { params, search } = Route.useLoaderData();
  const { viewer } = Route.useRouteContext();
  const { data } = useSuspenseQuery(calendarWeekQuery(viewer, params));
  const result = loadedOrMissing(data);
  if (!result) {
    return (
      <MissingRecord
        title="No encontramos este consultorio"
        list={{ label: "Agenda", to: "/agenda" }}
      />
    );
  }
  if (!result.week) {
    return <NoRooms isAdmin={viewer.roles.includes("admin")} />;
  }
  return (
    <Calendar
      week={result.week}
      roomChoices={result.roomChoices}
      search={viewedSearch(search, result.week)}
    />
  );
}

const NoRooms = ({ isAdmin }: { isAdmin: boolean }) => (
  <EmptyState
    icon={CalendarDaysIcon}
    title="Sin consultorios activos"
    description={
      isAdmin
        ? "Todavía no hay consultorios activos. Empezá creando uno en Consultorios."
        : "Todavía no hay consultorios activos."
    }
  >
    {isAdmin && <Button render={<Link to="/consultorios" />}>Ir a Consultorios</Button>}
  </EmptyState>
);

function Calendar(props: {
  week: CalendarWeek;
  roomChoices: Parameters<typeof CalendarFilters>[0]["roomChoices"];
  search: DatedSearch;
}) {
  const { week, search } = props;
  const [pickedId, setPickedId] = useState<string | null>(null);
  // The dialog shows the appointment as the week now has it, and closes when it left the week.
  const picked = week.days.flatMap((day) => day.cards).find((card) => card.id === pickedId);
  if (pickedId && !picked) {
    setPickedId(null);
  }
  // `Nuevo turno`, `Sobreturno`, a free cell and an appointment's `Dar sobreturno a esta hora` open
  // the booking dialog; its `Editar`, `Reprogramar` and `Cancelar turno` each open theirs in its place.
  const booking = useNewBooking();
  const change = useAppointmentChange();
  const todayDate = today(practiceTimeZone);
  const blank = {
    from: null,
    patient: null,
    practitionerId: null,
    // The viewed week's first day, or today when that is gone already.
    defaultDate: search.fecha < todayDate ? todayDate : search.fecha,
    overbooking: null,
  };
  const overbooking = { rooms: week.office.rooms };
  const openCell = (cell: PickedCell) =>
    booking.open({
      ...blank,
      from: {
        start: cell.start,
        roomName: week.room.name,
        // The medical service filtered starts the form, with its duration.
        medicalService: week.medicalServices.find((one) => one.id === week.filter.medicalServiceId),
      },
      practitionerId: cell.practitionerId,
    });

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        actions={
          <>
            <HeaderButton
              variant="outline"
              icon={CalendarPlusIcon}
              label="Sobreturno"
              onClick={() => booking.open({ ...blank, overbooking })}
            />
            <HeaderButton icon={PlusIcon} label="Nuevo turno" onClick={() => booking.open(blank)} />
          </>
        }
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CalendarFilters week={week} roomChoices={props.roomChoices} search={search} />
        <WeekNavigation search={search} />
      </div>
      <WeekGrid
        week={week}
        onPick={openCell}
        onOpen={(appointment) => setPickedId(appointment.id)}
      />
      <NewBookingDialog booking={booking} />
      <AppointmentChangeDialog change={change} />
      <AppointmentDialog
        appointment={picked ?? null}
        onClose={() => setPickedId(null)}
        onChanged={(id) => setPickedId((last) => (last === id ? null : last))}
        onChange={(kind, appointmentId) => {
          setPickedId(null);
          change.open({ change: kind, appointmentId });
        }}
        onOverbook={(appointment) => {
          setPickedId(null);
          booking.open({
            ...blank,
            from: { start: appointment.start, roomName: appointment.roomName },
            practitionerId: appointment.practitionerId,
            overbooking,
          });
        }}
      />
    </div>
  );
}

/** The week before and after, and a date to jump to. */
function WeekNavigation(props: { search: DatedSearch }) {
  const navigate = useNavigate();
  const { search } = props;
  const linkTo = (fecha: string) => ({ ...search, fecha });
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex items-center gap-1">
        <WeekLink
          label="Semana anterior"
          icon={ChevronLeftIcon}
          search={linkTo(shiftDate(search.fecha, -7))}
        />
        <span className="text-center text-sm font-medium">
          {formatLocalDate(search.fecha)} al {formatLocalDate(shiftDate(search.fecha, 6))}
        </span>
        <WeekLink
          label="Semana siguiente"
          icon={ChevronRightIcon}
          search={linkTo(shiftDate(search.fecha, 7))}
        />
      </div>
      <DateJump
        // A new week starts it over from that week.
        key={search.fecha}
        date={search.fecha}
        onJump={(fecha) => void navigate({ to: "/agenda", search: linkTo(fecha) })}
      />
    </div>
  );
}

const WeekLink = (props: { label: string; icon: LucideIcon; search: DatedSearch }) => (
  <IconTooltip
    label={props.label}
    render={
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={props.label}
        render={<Link to="/agenda" search={props.search} />}
      />
    }
  >
    <props.icon aria-hidden="true" />
  </IconTooltip>
);

/** A date to jump to, which holds what is typed until it is a whole date. */
function DateJump(props: { date: string; onJump: (date: string) => void }) {
  const [typed, setTyped] = useState(props.date);
  return (
    <div className="w-36">
      <DateInput
        aria-label="Ir a la fecha"
        value={typed}
        onValueChange={(value) => {
          setTyped(value);
          if (isDate(value) && value !== props.date) {
            props.onJump(value);
          }
        }}
      />
    </div>
  );
}

function WeekGrid(props: {
  week: CalendarWeek;
  onPick: (cell: PickedCell) => void;
  onOpen: (appointment: CalendarAppointment) => void;
}) {
  const { week } = props;
  const views = visibleWeekHours(
    week.days.map((day) => ({
      date: day.date,
      ranges: [...day.schedules, ...day.cards, ...day.busy],
    })),
    practiceTimeZone,
  );
  const [firstView] = views;
  if (!firstView) {
    throw new Error("A calendar week has at least one day");
  }
  // The grid renders only in the browser: drawn on the server, its cells and
  // cards cost the page more CPU than a Worker on the free plan gets (#139).
  // The server sends the week's data and an empty frame of the grid's height.
  return (
    <ClientOnly fallback={<WeekGridFrame view={firstView} />}>
      <div className="flex overflow-x-auto rounded-xl ring-1 ring-foreground/10">
        <TimeAxis view={firstView} />
        {week.days.flatMap((day, index) => {
          const view = views[index];
          return view
            ? [
                <DayColumn
                  key={day.date}
                  title={`${weekdayLabels.get(weekdayOf(day.date))} ${formatLocalDate(day.date).slice(0, 5)}`}
                  day={day}
                  view={view}
                  onPick={props.onPick}
                  onOpen={props.onOpen}
                />,
              ]
            : [];
        })}
      </div>
    </ClientOnly>
  );
}
