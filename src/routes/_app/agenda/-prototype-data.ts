import { createCollection } from "@tanstack/react-db";
import type { LoadSubsetOptions } from "@tanstack/react-db";
import { parseLoadSubsetOptions, queryCollectionOptions } from "@tanstack/query-db-collection";
import { queryOptions } from "@tanstack/react-query";
import type { Query, QueryClient } from "@tanstack/react-query";
import { tz } from "@date-fns/tz";
import { format } from "date-fns";

import { activeAppointmentStatuses, appointmentStatuses, mondayOf } from "#/lib/appointments.ts";
import type { AppointmentStatus, CalendarWeekQuery } from "#/lib/appointments.ts";
import type { StatusAction } from "#/lib/appointment-statuses.ts";
import { findFreeStarts, occurrencesDuring } from "#/lib/availability.ts";
import { cellMinutes } from "#/lib/calendar-layout.ts";
import { practiceTimeZone } from "#/lib/dates.ts";
import { isOneOf } from "#/lib/is-one-of.ts";
import { shiftDate } from "#/lib/schedules.ts";
import { toTimeRange } from "#/lib/time-ranges.ts";
import type { TimeRange } from "#/lib/time-ranges.ts";
import type {
  AppointmentRow,
  AppointmentScope,
  AvailabilityRow,
  ScheduleRow,
  SpanRow,
} from "#/organization/calendar-rows.prototype.ts";
import type { CalendarDay, CalendarWeek } from "#/organization/calendar-week.ts";
import { getCalendarWeekView, setAppointmentStatus } from "#/server/appointments.functions.ts";
import {
  getAppointmentRowsPrototype,
  getAvailabilityRowsPrototype,
  getCalendarFramePrototype,
} from "#/server/calendar-prototype.functions.ts";

// PROTOTYPE (prototype/tanstack-db-calendar, never merged): the data side of
// the calendar's two live-update variants. Option 1 keeps the server's view
// model and moves it into a query; option 2 reads rows from TanStack DB
// collections loaded on demand through TanStack Query, and derives the week's
// days in the browser. Both refresh on the same signal: "week W of room R
// changed", here faked by a button.

/** How long a read stays fresh: the push signal, not time, is what refreshes it. */
export const prototypeStaleTime = 30_000;

// Option 1: TanStack Query only.

export function weekQueryOptions(query: CalendarWeekQuery) {
  return queryOptions({
    queryKey: ["prototype-week", query],
    queryFn: () => getCalendarWeekView({ data: query }),
    staleTime: prototypeStaleTime,
  });
}

// Option 2: TanStack DB collections over Query.

export function frameQueryOptions(query: CalendarWeekQuery) {
  return queryOptions({
    queryKey: ["prototype-frame", query],
    queryFn: () => getCalendarFramePrototype({ data: query }),
    staleTime: prototypeStaleTime,
  });
}

/** The week's span in the practice's zone, Monday to Sunday. */
export function weekWindow(date: string): TimeRange {
  const monday = mondayOf(date);
  return toTimeRange(
    { kind: "days", firstDate: monday, lastDate: shiftDate(monday, 6) },
    practiceTimeZone,
  );
}

type RoomScope = Exclude<AppointmentScope, { appointmentId: string }>;

/** The statuses the calendar shows: every one when cancelled and no-show appointments are asked for. */
export function statusesShown(includeCancelledAndNoShow: boolean): AppointmentStatus[] | null {
  return includeCancelledAndNoShow ? null : [...activeAppointmentStatuses];
}

/** The Query key of an appointment scope: what the loader seeds and the collection derives. */
export function appointmentKey(scope: AppointmentScope) {
  if ("appointmentId" in scope) {
    return ["prototype-appointments", "appointment", scope.appointmentId];
  }
  const { roomId, from, ...rest } = scope;
  return ["prototype-appointments", roomId, from, rest];
}

export function availabilityKey(scope: { roomId: string; from: number; to: number }) {
  return ["prototype-availability", scope.roomId, scope.from, scope.to];
}

/** The pushed-down comparison on `field` with `operator`, when the live query has one. */
function comparison(options: LoadSubsetOptions | undefined, field: string, operator: string) {
  const { filters } = parseLoadSubsetOptions(options);
  return filters.find((one) => one.field.at(-1) === field && one.operator === operator);
}

function textFilter(options: LoadSubsetOptions | undefined, field: string, operator = "eq") {
  const value: unknown = comparison(options, field, operator)?.value;
  return typeof value === "string" ? value : null;
}

function numberFilter(options: LoadSubsetOptions | undefined, field: string, operator: string) {
  const value: unknown = comparison(options, field, operator)?.value;
  return typeof value === "number" ? value : null;
}

function statusFilter(options: LoadSubsetOptions | undefined): AppointmentStatus[] | null {
  const value: unknown = comparison(options, "status", "in")?.value;
  return Array.isArray(value) ? value.filter((one) => isOneOf(appointmentStatuses, one)) : null;
}

/** The scope a live query's predicate asks for, read back from the pushed-down filters. */
function appointmentScopeOf(options: LoadSubsetOptions | undefined): AppointmentScope | null {
  const appointmentId = textFilter(options, "id");
  if (appointmentId !== null) {
    return { appointmentId };
  }
  const roomId = textFilter(options, "roomId");
  const to = numberFilter(options, "startsAt", "lt");
  const from = numberFilter(options, "endsAt", "gt");
  if (roomId === null || from === null || to === null) {
    return null;
  }
  return {
    roomId,
    from,
    to,
    statuses: statusFilter(options),
    practitionerId: textFilter(options, "practitionerId"),
    medicalServiceId: textFilter(options, "medicalServiceId"),
  };
}

function availabilityScopeOf(options: LoadSubsetOptions | undefined) {
  const [roomId, from, to] = (textFilter(options, "scope") ?? "").split(":");
  if (!roomId || !from || !to) {
    return null;
  }
  return { roomId, from: Number(from), to: Number(to) };
}

export async function fetchAppointmentRows(scope: AppointmentScope): Promise<AppointmentRow[]> {
  const result = await getAppointmentRowsPrototype({ data: scope });
  if (!result.ok) {
    throw new Error(`Appointment rows refused: ${result.reason}`);
  }
  return result.rows;
}

export async function fetchAvailabilityRows(scope: {
  roomId: string;
  from: number;
  to: number;
}): Promise<AvailabilityRow[]> {
  const result = await getAvailabilityRowsPrototype({ data: scope });
  if (!result.ok) {
    throw new Error(`Availability rows refused: ${result.reason}`);
  }
  return result.rows;
}

/** A refusal of a status change, thrown so the optimistic change rolls back. */
export class StatusChangeRefused extends Error {
  constructor(
    readonly reason: Exclude<
      Awaited<ReturnType<typeof setAppointmentStatus>>,
      { ok: true }
    >["reason"],
  ) {
    super(`The status change was refused: ${reason}`);
  }
}

function createCalendarCollections(queryClient: QueryClient) {
  const availability = createCollection(
    queryCollectionOptions({
      id: "prototype-availability",
      queryClient,
      syncMode: "on-demand",
      staleTime: prototypeStaleTime,
      getKey: (row: AvailabilityRow) => row.key,
      queryKey: (options) => {
        const scope = availabilityScopeOf(options);
        return scope === null ? ["prototype-availability"] : availabilityKey(scope);
      },
      queryFn: (context) => {
        const scope = availabilityScopeOf(context.meta?.loadSubsetOptions);
        if (scope === null) {
          throw new Error("The availability rows load by a room's week");
        }
        return fetchAvailabilityRows(scope);
      },
    }),
  );
  const appointments = createCollection(
    queryCollectionOptions({
      id: "prototype-appointments",
      queryClient,
      syncMode: "on-demand",
      staleTime: prototypeStaleTime,
      getKey: (row: AppointmentRow) => row.id,
      queryKey: (options) => {
        const scope = appointmentScopeOf(options);
        return scope === null ? ["prototype-appointments"] : appointmentKey(scope);
      },
      queryFn: (context) => {
        const scope = appointmentScopeOf(context.meta?.loadSubsetOptions);
        if (scope === null) {
          throw new Error("The appointments load by a room's week or by id");
        }
        return fetchAppointmentRows(scope);
      },
      onUpdate: async ({ transaction, collection }) => {
        for (const mutation of transaction.mutations) {
          const { metadata } = mutation;
          const status =
            typeof metadata === "object" && metadata !== null && "status" in metadata
              ? metadata.status
              : undefined;
          if (!isOneOf(statusActionsSent, status)) {
            throw new Error("A prototype update carries the status action as its metadata");
          }
          const result = await setAppointmentStatus({
            data: { appointmentId: mutation.original.id, status },
          });
          if (!result.ok) {
            throw new StatusChangeRefused(result.reason);
          }
        }
        await Promise.all([collection.utils.refetch(), availability.utils.refetch()]);
      },
    }),
  );
  return { appointments, availability };
}

/** The status actions the optimistic change sends: cancelling has its own page. */
const statusActionsSent = [
  "confirmed",
  "checkedIn",
  "attended",
  "noShow",
] as const satisfies readonly StatusAction[];

const collectionsByClient = new WeakMap<
  QueryClient,
  ReturnType<typeof createCalendarCollections>
>();

/** One set of collections per QueryClient: the browser's, never a request's on the server. */
export function calendarCollections(queryClient: QueryClient) {
  const existing = collectionsByClient.get(queryClient);
  if (existing) {
    return existing;
  }
  const created = createCalendarCollections(queryClient);
  collectionsByClient.set(queryClient, created);
  return created;
}

/** Changes the status at once; the server's refusal rolls it back. */
export function changeStatusOptimistically(
  queryClient: QueryClient,
  appointmentId: string,
  status: (typeof statusActionsSent)[number],
) {
  return calendarCollections(queryClient).appointments.update(
    appointmentId,
    { metadata: { status } },
    (draft) => {
      draft.status = status;
      draft.actions = [];
      draft.undoStatus = null;
    },
  );
}

export function isOptimisticAction(
  action: StatusAction,
): action is (typeof statusActionsSent)[number] {
  return isOneOf(statusActionsSent, action);
}

// The signal: "week W of room R changed".

function weekOfKey(query: Query): string | null {
  const [, keyed] = query.queryKey;
  if (
    typeof keyed !== "object" ||
    keyed === null ||
    !("date" in keyed) ||
    typeof keyed.date !== "string"
  ) {
    return null;
  }
  return mondayOf(keyed.date);
}

function roomOfData(query: Query): string | null {
  const { data } = query.state;
  if (typeof data !== "object" || data === null || !("week" in data)) {
    return null;
  }
  const { week } = data;
  if (typeof week !== "object" || week === null || !("room" in week)) {
    return null;
  }
  const { room } = week;
  return typeof room === "object" && room !== null && "id" in room && typeof room.id === "string"
    ? room.id
    : null;
}

/**
 * What the client does on the signal "week of `date` in `roomId` changed",
 * either variant: invalidate every query that read it. Option 1's view and
 * option 2's frame are keyed by the URL, which may not name the room, so they
 * match on the room their data shows; option 2's rows are keyed by the scope.
 */
export function onWeekChanged(queryClient: QueryClient, roomId: string, date: string) {
  const window = weekWindow(date);
  const monday = mondayOf(date);
  return queryClient.invalidateQueries({
    predicate: (query) => {
      const [base, room, from] = query.queryKey;
      if (base === "prototype-week" || base === "prototype-frame") {
        return weekOfKey(query) === monday && roomOfData(query) === roomId;
      }
      if (base === "prototype-appointments" || base === "prototype-availability") {
        return room === roomId && from === +window.start;
      }
      return false;
    },
  });
}

/** After a write the screen awaited (booking): every prototype read is stale. */
export function afterAwaitedWrite(queryClient: QueryClient) {
  return queryClient.invalidateQueries({
    predicate: (query) => String(query.queryKey[0]).startsWith("prototype-"),
  });
}

// Option 2's days, derived in the browser from rows.

const onCellGrid = (start: Date) =>
  Number(format(start, "m", { in: tz(practiceTimeZone) })) % cellMinutes === 0;

/** The spans that match, as time ranges. */
const rangesOf = (spans: readonly SpanRow[], matches: (span: SpanRow) => boolean): TimeRange[] =>
  spans.flatMap((span) =>
    matches(span) ? [{ start: new Date(span.startsAt), end: new Date(span.endsAt) }] : [],
  );

const isSchedule = (row: AvailabilityRow): row is ScheduleRow => row.kind === "schedule";
const isSpan = (row: AvailabilityRow): row is SpanRow => row.kind !== "schedule";

/**
 * The free cells in the room of each practitioner viewed the viewer books for:
 * what `findFreeCells` in `calendar-week.ts` computes on the server, from the
 * same pure rule (`findFreeStarts`), fed by rows instead of queries.
 */
function deriveFreeStarts(
  rows: readonly AvailabilityRow[],
  options: {
    roomId: string;
    window: TimeRange;
    practitionerId: string | null;
    durationMinutes?: number;
  },
): CalendarDay["freeStarts"] {
  const schedules = rows.filter(isSchedule).filter((row) => row.bookable);
  const spans = rows.filter(isSpan);
  const closures = rangesOf(spans, (span) => span.kind === "closure");
  const practitionerIds = [...new Set(schedules.map((row) => row.practitionerId))].filter(
    (id) => options.practitionerId === null || id === options.practitionerId,
  );
  return practitionerIds
    .flatMap((practitionerId) => {
      const own = schedules.filter((row) => row.practitionerId === practitionerId);
      const appointmentSpans = spans.filter((span) => span.kind === "appointment");
      return findFreeStarts({
        schedules: own,
        timeOff: rangesOf(
          spans,
          (span) => span.kind === "timeOff" && span.practitionerId === practitionerId,
        ),
        closures,
        busy: rangesOf(appointmentSpans, (span) => span.practitionerId === practitionerId),
        roomBusy: appointmentSpans.flatMap((span) =>
          span.practitionerId !== practitionerId && span.roomId !== null
            ? [
                {
                  roomId: span.roomId,
                  during: { start: new Date(span.startsAt), end: new Date(span.endsAt) },
                },
              ]
            : [],
        ),
        gridMinutes: own[0]?.gridMinutes ?? cellMinutes,
        window: options.window,
        durationMinutes: options.durationMinutes ?? cellMinutes,
      }).flatMap((slot) =>
        slot.roomId === options.roomId && onCellGrid(slot.start)
          ? [{ start: slot.start, practitionerId }]
          : [],
      );
    })
    .sort((a, b) => +a.start - +b.start);
}

/** The week's days as the grid draws them, from the collections' rows. */
export function deriveDays(options: {
  date: string;
  roomId: string;
  practitionerId: string | null;
  durationMinutes?: number;
  appointments: readonly AppointmentRow[];
  availability: readonly AvailabilityRow[];
}): CalendarDay[] {
  const window = weekWindow(options.date);
  const monday = mondayOf(options.date);
  const freeStarts = deriveFreeStarts(options.availability, { ...options, window });
  const schedules = options.availability
    .filter(isSchedule)
    .filter(
      (row) => options.practitionerId === null || row.practitionerId === options.practitionerId,
    );
  return Array.from({ length: 7 }, (_, offset) => {
    const date = shiftDate(monday, offset);
    const range = toTimeRange({ kind: "days", firstDate: date, lastDate: date }, practiceTimeZone);
    const within = (instant: Date) => range.start <= instant && instant < range.end;
    return {
      date,
      schedules: schedules
        .flatMap((row) => occurrencesDuring(row, range))
        .filter((occurrence) => within(occurrence.start)),
      freeStarts: freeStarts.filter((free) => within(free.start)),
      cards: options.appointments.filter(
        (card) => card.start < range.end && card.end > range.start,
      ),
    };
  });
}

/**
 * Loads the week's rows into the Query cache under the keys the collections
 * derive, so the live queries find them there: on the server, where the cache
 * is dehydrated into the page, and on a navigation, before the page shows.
 */
export async function seedWeekRows(
  queryClient: QueryClient,
  week: CalendarWeek,
  query: { date: string; includeCancelledAndNoShow?: boolean },
) {
  const scopes = weekScopes({
    date: query.date,
    roomId: week.room.id,
    practitionerId: week.filter.practitionerId,
    medicalServiceId: week.filter.medicalServiceId,
    includeCancelledAndNoShow: query.includeCancelledAndNoShow === true,
  });
  await Promise.all([
    queryClient.fetchQuery({
      queryKey: appointmentKey(scopes.appointments),
      queryFn: () => fetchAppointmentRows(scopes.appointments),
      staleTime: prototypeStaleTime,
    }),
    queryClient.fetchQuery({
      queryKey: availabilityKey(scopes.availability),
      queryFn: () => fetchAvailabilityRows(scopes.availability),
      staleTime: prototypeStaleTime,
    }),
  ]);
}

/** The scopes the week reads, as the loader seeds them and the live queries ask for them. */
export function weekScopes(options: {
  date: string;
  roomId: string;
  practitionerId: string | null;
  medicalServiceId: string | null;
  includeCancelledAndNoShow: boolean;
}) {
  const window = weekWindow(options.date);
  const from = +window.start;
  const to = +window.end;
  return {
    appointments: {
      roomId: options.roomId,
      from,
      to,
      statuses: statusesShown(options.includeCancelledAndNoShow),
      practitionerId: options.practitionerId,
      medicalServiceId: options.medicalServiceId,
    } satisfies RoomScope,
    availability: { roomId: options.roomId, from, to },
  };
}
