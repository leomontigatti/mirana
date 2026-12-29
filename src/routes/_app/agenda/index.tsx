import { CalendarDaysIcon, CalendarPlusIcon, PlusIcon } from "lucide-react";
import { ClientOnly, Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import * as z from "zod";

import { EmptyState, EmptyStateLink } from "#/components/empty-state.tsx";
import { RefusalMessage } from "#/components/admin-form.tsx";
import { PageHeader } from "#/components/page-header.tsx";
import { DateInput } from "#/components/date-time-input.tsx";
import { isLocalDate } from "#/components/date-time-text.ts";
import { Button } from "#/components/shadcn/button.tsx";
import { mondayOf } from "#/lib/appointments.ts";
import { visibleWeekHours } from "#/lib/calendar-layout.ts";
import { practiceTimeZone } from "#/lib/dates.ts";
import { formatLocalDate } from "#/lib/dates.ts";
import { shiftDate, today, weekdayLabels, weekdayOf } from "#/lib/schedules.ts";
import type { CalendarAppointment, CalendarWeek } from "#/organization/calendar-week.ts";

import { useFormDialog } from "#/components/form-dialog.tsx";
import type { FormDialogControl } from "#/components/form-dialog.tsx";
import { useRefresh } from "#/hooks/use-refresh.ts";
import type { BookingStart } from "#/lib/booking-draft.ts";
import { NewBookingDialog } from "#/routes/_app/agenda/-new-booking.tsx";
import { CancelDialog } from "#/routes/_app/agenda/-cancel.tsx";
import { EditDialog } from "#/routes/_app/agenda/-edit.tsx";
import { RescheduleDialog } from "#/routes/_app/agenda/-reschedule.tsx";
import { AppointmentDialog } from "#/routes/_app/agenda/-appointment.tsx";
import type { AppointmentChange, PickedAppointment } from "#/routes/_app/agenda/-appointment.tsx";
import { DayColumn, TimeAxis, WeekGridFrame } from "#/routes/_app/agenda/-calendar.tsx";
import type { PickedCell } from "#/routes/_app/agenda/-calendar.tsx";
import type { CalendarSearch } from "#/routes/_app/agenda/-filter-changes.ts";
import { calendarWeekQuery } from "#/routes/_app/agenda/-calendar-query.ts";
import { CalendarFilters } from "#/routes/_app/agenda/-filters.tsx";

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

const refusalMessages = {
  unauthenticated: "Tu sesión terminó. Ingresá de nuevo.",
  forbidden: "Solo recepción, un administrador o un profesional pueden ver la agenda.",
  mustChangePassword: "Elegí una contraseña nueva para continuar.",
  invalidInput: "Revisá el consultorio y la fecha.",
  notFound: "No encontramos ese consultorio.",
};

function Agenda() {
  const { params, search } = Route.useLoaderData();
  const { viewer } = Route.useRouteContext();
  const { data: result } = useSuspenseQuery(calendarWeekQuery(viewer, params));
  const isAdmin = viewer.roles.includes("admin");
  if (!result.ok) {
    return <RefusalMessage message={refusalMessages[result.reason]} />;
  }
  if (!result.week) {
    return (
      <div className="flex flex-col gap-6">
        <EmptyState
          icon={CalendarDaysIcon}
          title="Sin consultorios activos"
          description={
            isAdmin
              ? "Todavía no hay consultorios activos. Empezá agregando uno en Consultorios."
              : "Todavía no hay consultorios activos."
          }
        >
          {isAdmin && (
            <EmptyStateLink link={<Link to="/consultorios" />}>Ir a Consultorios</EmptyStateLink>
          )}
        </EmptyState>
      </div>
    );
  }
  return (
    <Calendar
      week={result.week}
      roomChoices={result.roomChoices}
      search={viewedSearch(search, result.week)}
    />
  );
}

/** What a booking opens with: a clicked cell or appointment, or nothing. */
interface BookingOpening {
  from: BookingStart | null;
  practitionerId: string | null;
  overbooking: boolean;
}

const blankBooking: BookingOpening = { from: null, practitionerId: null, overbooking: false };

function Calendar(props: {
  week: CalendarWeek;
  roomChoices: Parameters<typeof CalendarFilters>[0]["roomChoices"];
  search: DatedSearch;
}) {
  const { week, search } = props;
  const [pickedId, setPickedId] = useState<string | null>(null);
  // The dialog shows the appointment as the week now has it, and closes when it left the week.
  const current = week.days.flatMap((day) => day.cards).find((card) => card.id === pickedId);
  if (pickedId && !current) {
    setPickedId(null);
  }
  const picked: PickedAppointment | null = current
    ? {
        appointment: current,
        practitioner: { id: current.practitionerId, displayName: current.practitionerName },
      }
    : null;
  // `Nuevo turno`, `Sobreturno`, a free cell and an appointment's `Dar sobreturno a esta hora` open
  // the booking dialog; its `Editar`, `Reprogramar` and `Cancelar turno` each open theirs in its place.
  const booking = useFormDialog();
  const [opening, setOpening] = useState(blankBooking);
  const change = useFormDialog();
  const [changed, setChanged] = useState<ChangedAppointment | null>(null);
  const openBooking = (next: BookingOpening) => {
    setOpening(next);
    booking.show();
  };
  const openCell = (cell: PickedCell) =>
    openBooking({
      from: {
        start: cell.start,
        roomName: week.room.name,
        // The medical service filtered starts the form, with its duration.
        medicalService: week.medicalServices.find((one) => one.id === week.filter.medicalServiceId),
      },
      practitionerId: cell.practitionerId,
      overbooking: false,
    });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        actions={
          <>
            <Button
              variant="outline"
              onClick={() => openBooking({ ...blankBooking, overbooking: true })}
            >
              <CalendarPlusIcon data-icon="inline-start" aria-hidden />
              Sobreturno
            </Button>
            <Button onClick={() => openBooking(blankBooking)}>
              <PlusIcon data-icon="inline-start" aria-hidden />
              Nuevo turno
            </Button>
          </>
        }
      />
      <CalendarFilters week={week} roomChoices={props.roomChoices} search={search} />
      <WeekNavigation search={search} />
      <WeekGrid
        week={week}
        onPick={openCell}
        onOpen={(appointment) => setPickedId(appointment.id)}
      />
      <BookingOverWeek dialog={booking} opening={opening} week={week} fecha={search.fecha} />
      <ChangeOverWeek dialog={change} changed={changed} />
      <AppointmentDialog
        picked={picked}
        onClose={() => setPickedId(null)}
        onChange={(kind, id) => {
          setPickedId(null);
          setChanged({ change: kind, id });
          change.show();
        }}
        onOverbook={(appointment) => {
          setPickedId(null);
          openBooking({
            from: { start: appointment.start, roomName: appointment.roomName },
            practitionerId: appointment.practitionerId,
            overbooking: true,
          });
        }}
      />
    </div>
  );
}

function BookingOverWeek(props: {
  dialog: FormDialogControl;
  opening: BookingOpening;
  week: CalendarWeek;
  fecha: string;
}) {
  const { opening, fecha } = props;
  const refresh = useRefresh();
  const todayDate = today(practiceTimeZone);
  if (!props.dialog.mounted) {
    return null;
  }
  return (
    <NewBookingDialog
      key={props.dialog.opening}
      dialog={props.dialog}
      from={opening.from}
      practitionerId={opening.practitionerId}
      // The viewed week's first day, or today when that is gone already.
      defaultDate={fecha < todayDate ? todayDate : fecha}
      overbooking={opening.overbooking ? { rooms: props.week.office.rooms } : null}
      onBooked={() => void refresh()}
    />
  );
}

const changeDialogs = { edit: EditDialog, reschedule: RescheduleDialog, cancel: CancelDialog };

interface ChangedAppointment {
  change: AppointmentChange;
  id: string;
}

function ChangeOverWeek(props: { dialog: FormDialogControl; changed: ChangedAppointment | null }) {
  const { dialog, changed } = props;
  const refresh = useRefresh();
  if (!dialog.mounted || !changed) {
    return null;
  }
  const ChangeDialog = changeDialogs[changed.change];
  return (
    <ChangeDialog
      key={dialog.opening}
      appointmentId={changed.id}
      dialog={dialog}
      onDone={() => void refresh()}
    />
  );
}

/** The week before and after, and a date to jump to. */
function WeekNavigation(props: { search: DatedSearch }) {
  const navigate = useNavigate();
  const { search } = props;
  const linkTo = (fecha: string) => ({ ...search, fecha });
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        variant="ghost"
        nativeButton={false}
        render={<Link to="/agenda" search={linkTo(shiftDate(search.fecha, -7))} />}
      >
        Semana anterior
      </Button>
      <span className="text-sm font-medium">
        Semana del {formatLocalDate(search.fecha)} al {formatLocalDate(shiftDate(search.fecha, 6))}
      </span>
      <Button
        variant="ghost"
        nativeButton={false}
        render={<Link to="/agenda" search={linkTo(shiftDate(search.fecha, 7))} />}
      >
        Semana siguiente
      </Button>
      <DateJump
        // A new week starts it over from that week.
        key={search.fecha}
        date={search.fecha}
        onJump={(fecha) => void navigate({ to: "/agenda", search: linkTo(fecha) })}
      />
    </div>
  );
}

/** A date to jump to, which holds what is typed until it is a whole date. */
function DateJump(props: { date: string; onJump: (date: string) => void }) {
  const [typed, setTyped] = useState(props.date);
  return (
    <div className="w-40">
      <DateInput
        id="ir-a-la-fecha"
        aria-label="Ir a la fecha"
        value={typed}
        onChange={(value) => {
          setTyped(value);
          if (isLocalDate(value)) {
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
      <div className="flex overflow-x-auto rounded-xl border">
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
