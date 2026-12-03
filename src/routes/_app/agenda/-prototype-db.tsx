import { ClientOnly, Link } from "@tanstack/react-router";
import { eq, gt, inArray, lt, useLiveQuery } from "@tanstack/react-db";
import { useIsFetching, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { ReactNode } from "react";

import { ErrorAlert } from "#/components/admin-form.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "#/components/ui/dialog.tsx";
import { statusActionLabels } from "#/lib/appointment-statuses.ts";
import { visibleWeekHours } from "#/lib/calendar-layout.ts";
import { formatTime, practiceTimeZone } from "#/lib/dates.ts";
import { mondayOf } from "#/lib/appointments.ts";
import { shiftDate } from "#/lib/schedules.ts";
import type { AppointmentRow } from "#/organization/calendar-rows.prototype.ts";
import type {
  CalendarAppointment,
  CalendarDay,
  CalendarWeek,
} from "#/organization/calendar-week.ts";

import { StatusLine, statusRefusalMessages } from "#/routes/_app/agenda/-appointment-status.tsx";
import { WeekGridFrame } from "#/routes/_app/agenda/-calendar.tsx";
import {
  StatusChangeRefused,
  calendarCollections,
  changeStatusOptimistically,
  deriveDays,
  isOptimisticAction,
  onWeekChanged,
  weekScopes,
} from "#/routes/_app/agenda/-prototype-data.ts";

// PROTOTYPE (prototype/tanstack-db-calendar, never merged): option 2's screens.
// The week's cards come from a live query over the appointments collection, its
// free cells are derived here from the availability rows, and a status change
// writes the collection at once, rolled back when the server refuses it.

/** The week drawn from the collections; the server renders the empty frame, as the grid does today. */
export function DbWeek(props: {
  week: CalendarWeek;
  date: string;
  includeCancelledAndNoShow: boolean;
  children: (days: CalendarDay[], onOpen: (appointment: CalendarAppointment) => void) => ReactNode;
}) {
  const monday = mondayOf(props.date);
  const [view] = visibleWeekHours(
    Array.from({ length: 7 }, (_, offset) => ({ date: shiftDate(monday, offset), ranges: [] })),
    practiceTimeZone,
  );
  return (
    <ClientOnly fallback={view ? <WeekGridFrame view={view} /> : null}>
      <LiveWeek {...props} />
    </ClientOnly>
  );
}

function LiveWeek(props: {
  week: CalendarWeek;
  date: string;
  includeCancelledAndNoShow: boolean;
  children: (days: CalendarDay[], onOpen: (appointment: CalendarAppointment) => void) => ReactNode;
}) {
  const { week } = props;
  const { appointments, availability } = calendarCollections(useQueryClient());
  const scopes = weekScopes({
    date: props.date,
    roomId: week.room.id,
    practitionerId: week.filter.practitionerId,
    medicalServiceId: week.filter.medicalServiceId,
    includeCancelledAndNoShow: props.includeCancelledAndNoShow,
  });
  const scope = scopes.appointments;
  const { roomId, from, to, statuses, practitionerId, medicalServiceId } = scope;
  const cards = useLiveQuery({
    query: (q) => {
      let query = q
        .from({ appointment: appointments })
        .where(({ appointment }) => eq(appointment.roomId, roomId))
        .where(({ appointment }) => lt(appointment.startsAt, to))
        .where(({ appointment }) => gt(appointment.endsAt, from));
      if (statuses !== null) {
        query = query.where(({ appointment }) => inArray(appointment.status, statuses));
      }
      if (practitionerId !== null) {
        query = query.where(({ appointment }) => eq(appointment.practitionerId, practitionerId));
      }
      if (medicalServiceId !== null) {
        query = query.where(({ appointment }) =>
          eq(appointment.medicalServiceId, medicalServiceId),
        );
      }
      return query.orderBy(({ appointment }) => appointment.startsAt);
    },
  });
  const availabilityScope = `${roomId}:${from}:${to}`;
  const inputs = useLiveQuery({
    query: (q) =>
      q.from({ row: availability }).where(({ row }) => eq(row.scope, availabilityScope)),
  });
  const [pickedId, setPickedId] = useState<string | null>(null);
  const days = deriveDays({
    date: props.date,
    roomId,
    practitionerId: week.filter.practitionerId,
    durationMinutes: week.medicalServices.find((one) => one.id === medicalServiceId)
      ?.durationMinutes,
    appointments: cards.data,
    availability: inputs.data,
  });
  const picked = cards.data.find((one) => one.id === pickedId) ?? null;
  return (
    <>
      {props.children(days, (appointment) => setPickedId(appointment.id))}
      <Dialog open={picked !== null} onOpenChange={(open) => !open && setPickedId(null)}>
        <DialogContent className="sm:max-w-md">
          {picked && <DbAppointmentDetails appointment={picked} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

function DbAppointmentDetails({ appointment }: { appointment: AppointmentRow }) {
  return (
    <>
      <DialogHeader>
        <DialogTitle>{appointment.patientName}</DialogTitle>
        <DialogDescription>
          {formatTime(appointment.start, practiceTimeZone)} a{" "}
          {formatTime(appointment.end, practiceTimeZone)} con {appointment.practitionerName} ·{" "}
          {appointment.medicalServiceName}
        </DialogDescription>
      </DialogHeader>
      <DbStatusSection appointment={appointment} />
      <div className="flex flex-col gap-1 text-sm">
        <p>
          <span className="text-muted-foreground">Consultorio:</span> {appointment.roomName}
        </p>
        <p>
          <span className="text-muted-foreground">Nota de recepción:</span>{" "}
          {appointment.receptionNote ?? "sin nota."}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          nativeButton={false}
          render={
            <Link
              to="/agenda/turnos/$appointmentId/editar"
              params={{ appointmentId: appointment.id }}
              search={{ variant: "db" }}
            />
          }
        >
          Editar
        </Button>
      </div>
    </>
  );
}

/** The status changes, written to the collection at once; a refusal rolls back and shows why. */
function DbStatusSection({ appointment }: { appointment: AppointmentRow }) {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  function change(status: Parameters<typeof changeStatusOptimistically>[2]) {
    setError(null);
    setPending(true);
    const transaction = changeStatusOptimistically(queryClient, appointment.id, status);
    transaction.when("settled").then(
      () => setPending(false),
      (failure: unknown) => {
        setPending(false);
        if (!(failure instanceof StatusChangeRefused)) {
          throw failure;
        }
        setError(statusRefusalMessages[failure.reason]);
      },
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <StatusLine appointment={appointment} />
      <div className="flex flex-wrap gap-2">
        {appointment.actions.filter(isOptimisticAction).map((status) => (
          <Button
            key={status}
            variant="outline"
            size="sm"
            disabled={pending}
            onClick={() => change(status)}
          >
            {statusActionLabels[status]}
          </Button>
        ))}
        {pending && <span className="text-sm text-muted-foreground">Guardando…</span>}
      </div>
      <ErrorAlert message={error} />
    </div>
  );
}

/** The appointment's own page, reading the same collection by id. */
export function AppointmentFromCollection(props: { appointmentId: string }) {
  return (
    <ClientOnly fallback={null}>
      <LiveAppointment appointmentId={props.appointmentId} />
    </ClientOnly>
  );
}

function LiveAppointment(props: { appointmentId: string }) {
  const { appointments } = calendarCollections(useQueryClient());
  const { appointmentId } = props;
  const found = useLiveQuery({
    query: (q) =>
      q
        .from({ appointment: appointments })
        .where(({ appointment }) => eq(appointment.id, appointmentId))
        .findOne(),
  });
  return (
    <section className="flex flex-col gap-3 rounded-xl border border-dashed p-4">
      <p className="text-sm font-medium">Prototipo · el turno desde la colección</p>
      {found.data ? (
        <DbStatusSection appointment={found.data} />
      ) : (
        <p className="text-sm text-muted-foreground">Cargando…</p>
      )}
    </section>
  );
}

/** The fake push signal, dev only: "this week of this room changed". */
export function PrototypeSignal(props: { variant: string; roomId: string; date: string }) {
  const queryClient = useQueryClient();
  const [sent, setSent] = useState(0);
  const fetching = useIsFetching({
    predicate: (query) => String(query.queryKey[0]).startsWith("prototype-"),
  });
  if (!import.meta.env.DEV) {
    return null;
  }
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed p-3 text-sm">
      <span className="font-medium">Prototipo · {props.variant}</span>
      <Button
        variant="outline"
        size="sm"
        onClick={() => {
          setSent((count) => count + 1);
          void onWeekChanged(queryClient, props.roomId, props.date);
        }}
      >
        Esta semana cambió (señal simulada)
      </Button>
      <span className="text-muted-foreground">
        Señales: {sent} · {fetching > 0 ? `Cargando ${fetching}…` : "Al día"}
      </span>
    </div>
  );
}
