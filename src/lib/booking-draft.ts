import { tz } from "@date-fns/tz";
import * as z from "zod";
import { format } from "date-fns";

import {
  bookingInputSchema,
  mondayOf,
  overbookingInputSchema,
  rescheduleSchema,
} from "#/lib/appointments.ts";
import {
  appliesOn,
  blockedBy,
  coveringSchedule,
  durationMinutesSchema,
  freeStartsByDay,
} from "#/lib/availability.ts";
import type { AvailabilityQuery, WorkingTime, WorkingTimeQuery } from "#/lib/availability.ts";
import { formatTime, practiceTimeZone } from "#/lib/dates.ts";
import { shiftDate, shortTime, today } from "#/lib/schedules.ts";
import { hasPassed, instantOf, toTimeRange } from "#/lib/time-ranges.ts";
import type { TimeRange } from "#/lib/time-ranges.ts";

// The booking form's values, from either entry (docs/domain/appointments.md §
// Booking), and what they book.

export interface PickedStart {
  start: Date;
  roomName: string;
}

export interface BookingWarning {
  kind: "overlap" | "sameDay";
  start: Date;
  end: Date;
  practitionerName: string;
}

export interface PickedPatient {
  id: string;
  name: string;
  /** What tells two patients of the same name apart. */
  document?: string | null;
}

/**
 * The booking form's values. A booking picks a free `start`, from the week
 * from `freeFrom` unless a clicked cell fixed it; an overbooking types its
 * local `date` and `time`, and a room or none. Numbers hold their text, as typed.
 */
export interface BookingValues {
  patient: PickedPatient | null;
  practitionerId: string;
  medicalServiceId: string;
  durationMinutes: string;
  start: PickedStart | null;
  freeFrom: string;
  date: string;
  time: string;
  /** Empty for the room of the schedule the overbooking falls in. */
  roomId: string;
  receptionNote: string;
}

/** Where a booking starts from: a clicked free cell, or an appointment an overbooking goes over. */
export interface BookingStart extends PickedStart {
  /** The medical service the calendar is narrowed to. */
  medicalService?: { id: string; durationMinutes: number } | null;
}

export function initialBookingValues(
  from: BookingStart | null,
  practitionerIds: readonly string[],
  defaultDate: string,
  patient: PickedPatient | null = null,
): BookingValues {
  const medicalService = from?.medicalService ?? null;
  const date = from ? format(from.start, "yyyy-MM-dd", { in: tz(practiceTimeZone) }) : defaultDate;
  const time = from ? formatTime(from.start, practiceTimeZone) : "";
  return {
    patient,
    practitionerId: practitionerIds.length === 1 ? (practitionerIds[0] ?? "") : "",
    medicalServiceId: medicalService?.id ?? "",
    durationMinutes: medicalService ? String(medicalService.durationMinutes) : "",
    start: from && { start: from.start, roomName: from.roomName },
    freeFrom: defaultDate,
    date,
    time,
    roomId: "",
    receptionNote: "",
  };
}

/** Another practitioner picked: the services and the free times are each one's own. */
export const withPractitioner = (values: BookingValues, practitionerId: string): BookingValues => ({
  ...values,
  practitionerId,
  medicalServiceId: "",
  durationMinutes: "",
  start: null,
});

/**
 * Another service or duration. A start picked for the last one may not fit, so it goes; a clicked
 * cell's, `from`, stays, and the server checks it.
 */
export const withService = (
  values: BookingValues,
  changed: Partial<Pick<BookingValues, "medicalServiceId" | "durationMinutes">>,
  from: PickedStart | null,
): BookingValues => ({
  ...values,
  ...changed,
  start: values.start?.start === from?.start ? values.start : null,
});

function partialInputOf(values: BookingValues) {
  return {
    patientId: values.patient?.id,
    practitionerId: values.practitionerId,
    medicalServiceId: values.medicalServiceId,
    durationMinutes: Number(values.durationMinutes),
    receptionNote: values.receptionNote,
  };
}

export function bookingRequestOf(values: BookingValues) {
  return bookingInputSchema.safeParse(
    { ...partialInputOf(values), start: values.start?.start },
    { reportInput: true },
  );
}

export function overbookingRequestOf(values: BookingValues) {
  return overbookingInputSchema.safeParse({
    ...partialInputOf(values),
    start: typedStart(values) ?? undefined,
    roomId: values.roomId || null,
  });
}

export const bookingFieldNames = { patientId: "patient" };

export const overbookingFieldNames = { patientId: "patient", start: "time" };

/** The instant an overbooking's date and time name, once both are whole. */
export function typedStart(values: Pick<BookingValues, "date" | "time">): Date | null {
  return isWholeDate(values.date) && isWholeTime(values.time)
    ? instantOf(values.date, values.time, practiceTimeZone)
    : null;
}

function isWholeDate(date: string): boolean {
  return z.iso.date().safeParse(date).success;
}

function isWholeTime(time: string): boolean {
  return z.iso.time({ precision: -1 }).safeParse(time).success;
}

/**
 * The free times a week picker asks for: Monday to Sunday from `week`, once
 * there is a practitioner and a valid duration. A rescheduled appointment's own
 * time counts as free.
 */
export function freeWeekQueryOf(asked: {
  practitionerId: string;
  durationMinutes: string;
  week: string;
  appointmentId?: string;
}): AvailabilityQuery | null {
  const duration = durationMinutesSchema.safeParse(Number(asked.durationMinutes));
  if (!duration.success || asked.practitionerId === "") {
    return null;
  }
  return {
    practitionerId: asked.practitionerId,
    firstDate: asked.week,
    lastDate: shiftDate(asked.week, 6),
    durationMinutes: duration.data,
    appointmentId: asked.appointmentId,
  };
}

/**
 * A week's days with their free times, those already gone left out: Monday to
 * Friday, and a weekend day only when it has any. `past` tells a day gone from
 * one that is full.
 */
export function freeWeekOf(week: string, starts: readonly PickedStart[], now: number) {
  const byDate = new Map(
    freeStartsByDay(starts.filter((free) => !hasPassed(free.start, now))).map((day) => [
      day.date,
      day.starts,
    ]),
  );
  const todayDate = today(practiceTimeZone, new Date(now));
  return Array.from({ length: 7 }, (_, index) => shiftDate(week, index))
    .map((date) => ({ date, starts: byDate.get(date) ?? [], past: date < todayDate }))
    .filter((day, index) => index < 5 || day.starts.length > 0);
}

type FreeDay = ReturnType<typeof freeWeekOf>[number];

/** The Monday a week picker opens on: the week of `from`, never before this one. */
export function firstFreeWeek(from: string, now: number): string {
  const thisWeek = mondayOf(today(practiceTimeZone, new Date(now)));
  const asked = mondayOf(from);
  return asked < thisWeek ? thisWeek : asked;
}

/** The day whose free times show: the first of `asked` that has any, else the week's first that does. */
export function shownFreeDay(
  days: readonly FreeDay[],
  asked: readonly (string | null)[],
): FreeDay | undefined {
  const free = days.filter((day) => day.starts.length > 0);
  const wanted = asked.find((date) => free.some((day) => day.date === date));
  return free.find((day) => day.date === wanted) ?? free[0];
}

export interface RescheduleValues {
  durationMinutes: string;
  freeFrom: string;
  start: PickedStart | null;
}

export function rescheduleRequestOf(values: RescheduleValues, appointmentId: string) {
  return rescheduleSchema.safeParse(
    {
      appointmentId,
      start: values.start?.start,
      durationMinutes: Number(values.durationMinutes),
    },
    { reportInput: true },
  );
}

/** The booking dialog's steps, in order: who, with whom, what, when, and the confirmation. */
export type BookingStep = "patient" | "practitioner" | "medicalService" | "when" | "confirm";

const everyStep: readonly BookingStep[] = [
  "patient",
  "practitioner",
  "medicalService",
  "when",
  "confirm",
];

/** The steps a booking asks: what its entry point already knows is left out, unless a refusal `reopened` it. */
export function bookingSteps(
  asks: { patient: boolean; practitioner: boolean; time: boolean },
  reopened: readonly BookingStep[] = [],
): BookingStep[] {
  const known = new Set<BookingStep>();
  if (!asks.patient) {
    known.add("patient");
  }
  if (!asks.practitioner) {
    known.add("practitioner");
  }
  if (!asks.time) {
    known.add("when");
  }
  return everyStep.filter((step) => !known.has(step) || reopened.includes(step));
}

/** A field a step asks, while it has no answer. */
type UnansweredField =
  | "patient"
  | "practitionerId"
  | "medicalServiceId"
  | "durationMinutes"
  | "start";

/** The first field of the step still without an answer; an overbooking's time is `overbookingProblem`'s. */
export function unansweredField(step: BookingStep, values: BookingValues): UnansweredField | null {
  if (step === "patient") {
    return values.patient ? null : "patient";
  }
  if (step === "practitioner") {
    return values.practitionerId ? null : "practitionerId";
  }
  if (step === "medicalService") {
    if (!values.medicalServiceId) {
      return "medicalServiceId";
    }
    const duration = durationMinutesSchema.safeParse(Number(values.durationMinutes));
    return duration.success ? null : "durationMinutes";
  }
  return step === "when" && !values.start ? "start" : null;
}

/** Whether the step has its answer, so it folds into it. */
function isAnswered(step: BookingStep, values: BookingValues, overbooking: boolean) {
  return step === "when" && overbooking
    ? typedStart(values) !== null
    : unansweredField(step, values) === null;
}

/** The first step without an answer, an earlier one cleared meanwhile included, or the confirmation. */
export function nextBookingStep(
  steps: readonly BookingStep[],
  values: BookingValues,
  overbooking: boolean,
): BookingStep {
  return steps.find((step) => !isAnswered(step, values, overbooking)) ?? "confirm";
}

/** Whether a booking asks its time: an overbooking always, another unless the cell it opened from still fixes it. */
export function asksBookingTime(
  from: PickedStart | null,
  values: BookingValues,
  overbooking: boolean,
): boolean {
  return overbooking || from === null || values.start?.start !== from.start;
}

/** How a step shows: open, folded into its answer, or still to come. */
export function stepStateOf(
  step: BookingStep,
  current: BookingStep,
  values: BookingValues,
  overbooking: boolean,
): "answered" | "current" | "ahead" {
  if (step === current) {
    return "current";
  }
  return step !== "confirm" && isAnswered(step, values, overbooking) ? "answered" : "ahead";
}

const stepFields = new Map<string, BookingStep>([
  ["patient", "patient"],
  ["practitionerId", "practitioner"],
  ["medicalServiceId", "medicalService"],
  ["durationMinutes", "medicalService"],
  ["start", "when"],
  ["date", "when"],
  ["time", "when"],
  ["roomId", "when"],
]);

/** The step that asks `field`, where its refusal shows. */
export function stepOfField(field: string): BookingStep {
  return stepFields.get(field) ?? "confirm";
}

/** The step open, and those a refusal asked again though the entry point knew their answer. */
export interface BookingProgress {
  step: BookingStep;
  reopened: readonly BookingStep[];
}

/** Where a refusal about `field` leaves the steps: at the one that asks it, or as they were for a refusal about none. */
export function refusedAt(progress: BookingProgress, field: string): BookingProgress {
  if (field === "") {
    return progress;
  }
  const step = stepOfField(field);
  return { step, reopened: [...progress.reopened, step] };
}

const covers = (range: TimeRange, span: TimeRange) =>
  range.start <= span.start && span.end <= range.end;

/** What takes the whole of `date` from the practitioner, whatever their hours: no overbooking goes there. */
export function dayBlock(
  working: Pick<WorkingTime, "timeOff" | "closures">,
  date: string,
): "timeOff" | "closed" | null {
  const day = toTimeRange({ kind: "days", firstDate: date, lastDate: date }, practiceTimeZone);
  if (working.timeOff.some((range) => covers(range, day))) {
    return "timeOff";
  }
  return working.closures.some((range) => covers(range, day)) ? "closed" : null;
}

/** The practitioner's hours on `date`, local `HH:MM`, in order. */
export function hoursOn(working: Pick<WorkingTime, "schedules">, date: string) {
  return working.schedules
    .filter((schedule) => appliesOn(schedule, date))
    .map((schedule) => ({ start: shortTime(schedule.startTime), end: shortTime(schedule.endTime) }))
    .sort((a, b) => a.start.localeCompare(b.start));
}

/** The typed span, once the date, the time and the duration are whole. */
function typedSpan(values: BookingValues): TimeRange | null {
  const start = typedStart(values);
  const duration = durationMinutesSchema.safeParse(Number(values.durationMinutes));
  return start && duration.success
    ? { start, end: new Date(+start + duration.data * 60_000) }
    : null;
}

/** The room of the schedule the typed time falls in; none outside the practitioner's hours. */
export function typedRoomId(values: BookingValues, working: WorkingTime): string | null {
  const span = typedSpan(values);
  return (span && coveringSchedule(working.schedules, span)?.roomId) ?? null;
}

/** The overbooking's room: the one picked, or its schedule's once the working time is known. */
export function overbookingRoomId(
  values: BookingValues,
  working: WorkingTime | undefined,
): string | null {
  return values.roomId || (working ? typedRoomId(values, working) : null);
}

/**
 * The working time an overbooking's form reads: the month of `date`, or today's
 * while it is half typed, from its first day as far as a calendar month goes.
 */
export function workingMonthQueryOf(
  practitionerId: string,
  date: string,
  todayDate: string,
): WorkingTimeQuery | null {
  if (practitionerId === "") {
    return null;
  }
  const firstDate = `${(isWholeDate(date) ? date : todayDate).slice(0, 8)}01`;
  return { practitionerId, firstDate, lastDate: shiftDate(firstDate, 30) };
}

type OverbookingProblem =
  | { field: "date" | "time"; reason: "untyped" }
  | { field: "time"; reason: "past" | "timeOff" | "closed" }
  | { field: "roomId"; reason: "roomRequired" };

/**
 * What the server would refuse of an overbooking's typed time, before sending
 * it; `working`, once loaded, is the working time around the typed date.
 */
export function overbookingProblem(
  values: BookingValues,
  working: WorkingTime | undefined,
  now: number,
): OverbookingProblem | null {
  const start = typedStart(values);
  if (!start) {
    return { field: isWholeDate(values.date) ? "time" : "date", reason: "untyped" };
  }
  if (hasPassed(start, now)) {
    return { field: "time", reason: "past" };
  }
  const span = typedSpan(values);
  if (!working || !span) {
    return null;
  }
  const blocked = blockedBy(span, working);
  if (blocked) {
    return { field: "time", reason: blocked === "closure" ? "closed" : blocked };
  }
  return overbookingRoomId(values, working) ? null : { field: "roomId", reason: "roomRequired" };
}
