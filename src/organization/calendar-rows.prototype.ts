import { and, asc, eq, inArray, or } from "drizzle-orm";
import * as z from "zod";

import { actsForEveryone } from "#/lib/access.ts";
import { activeAppointmentStatuses, appointmentStatuses } from "#/lib/appointments.ts";
import type { CalendarWeekQuery } from "#/lib/appointments.ts";

import { toDayAppointment } from "#/organization/appointments.ts";
import type { DayAppointment } from "#/organization/appointments.ts";
import { meets } from "#/organization/availability.ts";
import { getCalendarWeek } from "#/organization/calendar-week.ts";
import type { Writer } from "#/organization/database.ts";
import type { Acting } from "#/organization/members.ts";
import {
  appointment,
  closure,
  medicalService,
  member,
  office,
  patient,
  practitioner,
  room,
  schedule,
  timeOff,
} from "#/organization/schema.ts";

// PROTOTYPE (branch `prototype/tanstack-db-calendar`, never merged): the
// calendar as rows for the TanStack DB variant, beside the view model
// `calendar-week.ts` builds. Three reads: the week's frame (rooms, practitioners,
// medical services, the filter as applied) without its days, the appointments
// a scope asks for, and the inputs the browser derives free starts from.

const appointmentScopeSchema = z.union([
  z.object({
    roomId: z.uuid(),
    from: z.int(),
    to: z.int(),
    statuses: z.array(z.enum(appointmentStatuses)).nullable(),
    practitionerId: z.uuid().nullable(),
    medicalServiceId: z.uuid().nullable(),
  }),
  z.object({ appointmentId: z.uuid() }),
]);

export type AppointmentScope = z.infer<typeof appointmentScopeSchema>;

/** An appointment as the collection holds it: the calendar's card, with the fields its subsets filter on. */
export type AppointmentRow = DayAppointment & {
  startsAt: number;
  endsAt: number;
  medicalServiceId: string;
};

/** The week without its days: what the filters and the header read. */
export function getCalendarFrame(writer: Writer, acting: Acting, input: CalendarWeekQuery) {
  const result = getCalendarWeek(writer, acting, input);
  if (!result.ok || result.week === null) {
    return result;
  }
  return { ...result, week: { ...result.week, days: [] } };
}

/** The appointments of the scope `acting` sees in full: all for whoever books for everyone, else their own. */
export function listAppointmentRows(
  writer: Writer,
  acting: Acting,
  input: AppointmentScope,
): { ok: true; rows: AppointmentRow[] } | { ok: false; reason: "invalidInput" } {
  const parsed = appointmentScopeSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, reason: "invalidInput" };
  }
  const scope = parsed.data;
  const where =
    "appointmentId" in scope
      ? eq(appointment.id, scope.appointmentId)
      : and(
          eq(appointment.roomId, scope.roomId),
          meets(appointment, { start: new Date(scope.from), end: new Date(scope.to) }),
          scope.statuses === null ? undefined : inArray(appointment.status, scope.statuses),
          scope.practitionerId === null
            ? undefined
            : eq(appointment.practitionerId, scope.practitionerId),
          scope.medicalServiceId === null
            ? undefined
            : eq(appointment.medicalServiceId, scope.medicalServiceId),
        );
  const rows = writer
    .select({
      id: appointment.id,
      patientId: appointment.patientId,
      practitionerId: appointment.practitionerId,
      practitionerName: practitioner.displayName,
      practitionerUserId: practitioner.memberId,
      startsAt: appointment.startsAt,
      endsAt: appointment.endsAt,
      status: appointment.status,
      previousStatus: appointment.previousStatus,
      statusChangedAt: appointment.statusChangedAt,
      cancelledBy: appointment.cancelledBy,
      cancellationReason: appointment.cancellationReason,
      overbooking: appointment.overbooking,
      firstName: patient.firstName,
      lastName: patient.lastName,
      chosenName: patient.chosenName,
      medicalServiceId: appointment.medicalServiceId,
      medicalServiceName: medicalService.name,
      color: practitioner.color,
      roomId: appointment.roomId,
      roomName: room.name,
      officeId: office.id,
      receptionNote: appointment.receptionNote,
    })
    .from(appointment)
    .innerJoin(practitioner, eq(practitioner.id, appointment.practitionerId))
    .innerJoin(room, eq(room.id, appointment.roomId))
    .innerJoin(office, eq(office.id, room.officeId))
    .innerJoin(patient, eq(patient.id, appointment.patientId))
    .innerJoin(medicalService, eq(medicalService.id, appointment.medicalServiceId))
    .where(where)
    .orderBy(asc(appointment.startsAt), asc(appointment.id))
    .all();
  const now = new Date();
  return {
    ok: true,
    rows: rows.flatMap((booked) => {
      const own = booked.practitionerUserId === acting.userId;
      if (!actsForEveryone(acting) && !own) {
        return [];
      }
      return [
        {
          ...toDayAppointment(booked, { roles: acting.roles, own }, now),
          startsAt: booked.startsAt,
          endsAt: booked.endsAt,
          medicalServiceId: booked.medicalServiceId,
        },
      ];
    }),
  };
}

const availabilityScopeSchema = z.object({ roomId: z.uuid(), from: z.int(), to: z.int() });

/** The longest duration a free start is looked for, which a span past the week's end can still block. */
const longestDurationMs = 720 * 60_000;

/** A schedule in the room, with what the browser needs to look for its free starts. */
export interface ScheduleRow {
  key: string;
  scope: string;
  kind: "schedule";
  practitionerId: string;
  /** Whether `acting` may book for its practitioner now, in an active room and office. */
  bookable: boolean;
  gridMinutes: number;
  officeId: string;
  roomId: string;
  weekdays: number[];
  startTime: string;
  endTime: string;
  firstDate: string;
  lastDate: string | null;
}

/** A span that blocks free starts: time off, a closure, or an active appointment, with no patient. */
export interface SpanRow {
  key: string;
  scope: string;
  kind: "timeOff" | "closure" | "appointment";
  practitionerId: string | null;
  roomId: string | null;
  startsAt: number;
  endsAt: number;
}

export type AvailabilityRow = ScheduleRow | SpanRow;

/**
 * What free starts in the room that week are derived from: its schedules, its
 * practitioners' time off, the closures, their active appointments anywhere
 * and every active appointment in the room. Rows carry the scope they were read
 * for, since what belongs to a room's week is not a field of the rows.
 */
export function listAvailabilityRows(
  writer: Writer,
  acting: Acting,
  input: { roomId: string; from: number; to: number },
): { ok: true; rows: AvailabilityRow[] } | { ok: false; reason: "invalidInput" } {
  const parsed = availabilityScopeSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, reason: "invalidInput" };
  }
  const { roomId, from, to } = parsed.data;
  const scope = `${roomId}:${from}:${to}`;
  const reach = { start: new Date(from), end: new Date(to + longestDurationMs) };
  const schedules = writer
    .select({
      id: schedule.id,
      practitionerId: schedule.practitionerId,
      gridMinutes: practitioner.gridMinutes,
      userId: member.userId,
      roles: member.roles,
      memberActive: member.active,
      roomActive: room.active,
      officeActive: office.active,
      officeId: office.id,
      roomId: schedule.roomId,
      weekdays: schedule.weekdays,
      startTime: schedule.startTime,
      endTime: schedule.endTime,
      firstDate: schedule.firstDate,
      lastDate: schedule.lastDate,
    })
    .from(schedule)
    .innerJoin(practitioner, eq(practitioner.id, schedule.practitionerId))
    .innerJoin(member, eq(member.userId, practitioner.memberId))
    .innerJoin(room, eq(room.id, schedule.roomId))
    .innerJoin(office, eq(office.id, room.officeId))
    .where(eq(schedule.roomId, roomId))
    .all();
  const practitionerIds = [...new Set(schedules.map((row) => row.practitionerId))];
  const scheduleRows: ScheduleRow[] = schedules.map((row) => ({
    key: `${scope}:schedule:${row.id}`,
    scope,
    kind: "schedule",
    practitionerId: row.practitionerId,
    bookable:
      row.memberActive &&
      row.roles.includes("practitioner") &&
      row.roomActive &&
      row.officeActive &&
      (actsForEveryone(acting) || row.userId === acting.userId),
    gridMinutes: row.gridMinutes,
    officeId: row.officeId,
    roomId: row.roomId,
    weekdays: [...row.weekdays],
    startTime: row.startTime,
    endTime: row.endTime,
    firstDate: row.firstDate,
    lastDate: row.lastDate,
  }));
  const timeOffRows = writer
    .select({
      id: timeOff.id,
      practitionerId: timeOff.practitionerId,
      startsAt: timeOff.startsAt,
      endsAt: timeOff.endsAt,
    })
    .from(timeOff)
    .where(and(inArray(timeOff.practitionerId, practitionerIds), meets(timeOff, reach)))
    .all();
  const closureRows = writer
    .select({ id: closure.id, startsAt: closure.startsAt, endsAt: closure.endsAt })
    .from(closure)
    .where(meets(closure, reach))
    .all();
  const appointmentRows = writer
    .select({
      id: appointment.id,
      practitionerId: appointment.practitionerId,
      roomId: appointment.roomId,
      startsAt: appointment.startsAt,
      endsAt: appointment.endsAt,
    })
    .from(appointment)
    .where(
      and(
        inArray(appointment.status, [...activeAppointmentStatuses]),
        meets(appointment, reach),
        or(eq(appointment.roomId, roomId), inArray(appointment.practitionerId, practitionerIds)),
      ),
    )
    .all();
  const span = (
    kind: SpanRow["kind"],
    row: {
      id: string;
      practitionerId: string | null;
      roomId: string | null;
      startsAt: number;
      endsAt: number;
    },
  ): SpanRow => ({
    key: `${scope}:${kind}:${row.id}`,
    scope,
    kind,
    practitionerId: row.practitionerId,
    roomId: row.roomId,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
  });
  return {
    ok: true,
    rows: [
      ...scheduleRows,
      ...timeOffRows.map((row) => span("timeOff", { ...row, roomId: null })),
      ...closureRows.map((row) => span("closure", { ...row, practitionerId: null, roomId: null })),
      ...appointmentRows.map((row) => span("appointment", row)),
    ],
  };
}
