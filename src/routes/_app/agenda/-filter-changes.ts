import { pickedOf } from "#/components/filter-groups.ts";
import { appointmentStatuses, activeAppointmentStatuses } from "#/lib/appointments.ts";
import type { AppointmentStatus } from "#/lib/appointments.ts";
import type {
  CalendarAppointment,
  CalendarWeek,
  RoomChoice,
} from "#/organization/calendar-week.ts";

// PROTOTYPE LEO-37: the calendar's filters as sets. Throwaway; the loader asks
// for the whole room and week, and the picks narrow it here in the browser.

// What each calendar filter does to the URL: a new room drops the other filters,
// its practitioners being others; a medical service brings its practitioner.

/** What the calendar's URL asks for, each value already parsed. */
export interface CalendarSearch {
  consultorio?: string;
  profesional?: string[];
  prestacion?: string[];
  /** Absent, the calendar's default: every status but cancelled and no-show. */
  estado?: AppointmentStatus[];
  fecha?: string;
}

export interface CalendarPicks {
  practitioners: string[];
  services: string[];
  statuses: AppointmentStatus[];
}

export const defaultStatuses: AppointmentStatus[] = [...activeAppointmentStatuses];

export const picksOf = (search: CalendarSearch): CalendarPicks => ({
  practitioners: search.profesional ?? [],
  services: search.prestacion ?? [],
  statuses: search.estado ?? defaultStatuses,
});

type Week = Pick<CalendarWeek, "practitioners" | "medicalServices">;

export type CalendarFilterId = "consultorio" | "profesional" | "prestacion" | "estado";

/** The active rooms, and the viewed room, which may be deactivated since. */
export function roomOptions(viewed: RoomChoice, roomChoices: RoomChoice[]) {
  const options = roomChoices.map((room) => ({ value: room.id, label: room.name }));
  return options.some((option) => option.value === viewed.id)
    ? options
    : [{ value: viewed.id, label: viewed.name }, ...options];
}

/** The picked practitioners' medical services, or everyone's named with their practitioner. */
export function serviceOptions(week: Week, practitioners: string[]) {
  const names = new Map(week.practitioners.map((one) => [one.id, one.displayName]));
  const named = practitioners.length !== 1;
  return week.medicalServices
    .filter((one) => practitioners.length === 0 || practitioners.includes(one.practitionerId))
    .map((one) => ({
      value: one.id,
      label: `${one.name} (${one.durationMinutes} min)${named ? ` · ${names.get(one.practitionerId)}` : ""}`,
    }));
}

/** The URL change a filter's new values make; an empty list removes the filter. */
export function filterChange(
  id: CalendarFilterId,
  values: string[],
  week: Week,
  picks: CalendarPicks,
): CalendarSearch {
  const some = (list: string[]) => (list.length === 0 ? undefined : list);
  if (id === "consultorio") {
    return { consultorio: values[0], profesional: undefined, prestacion: undefined };
  }
  if (id === "estado") {
    return { estado: pickedOf(appointmentStatuses, values) };
  }
  if (id === "profesional") {
    const kept = picks.services.filter((serviceId) =>
      values.includes(ownerOf(week, serviceId) ?? ""),
    );
    return {
      profesional: some(values),
      prestacion: values.length === 0 ? some(picks.services) : some(kept),
    };
  }
  const owners = values.flatMap((serviceId) => ownerOf(week, serviceId) ?? []);
  const practitioners =
    picks.practitioners.length === 0 ? [] : [...new Set([...picks.practitioners, ...owners])];
  return { prestacion: some(values), profesional: some(practitioners) };
}

const ownerOf = (week: Week, serviceId: string) =>
  week.medicalServices.find((one) => one.id === serviceId)?.practitionerId;

type Facet = "practitioners" | "services" | "statuses";

/** Whether `card` passes every pick but `except`'s: each filter's own counts ignore its picks. */
export function passes(
  card: CalendarAppointment,
  week: Week,
  picks: CalendarPicks,
  except?: Facet,
) {
  const serviceNames = new Set(
    week.medicalServices
      .filter((one) => picks.services.includes(one.id))
      .map((one) => `${one.practitionerId}:${one.name}`),
  );
  return (
    (except === "practitioners" ||
      picks.practitioners.length === 0 ||
      picks.practitioners.includes(card.practitionerId)) &&
    (except === "services" ||
      picks.services.length === 0 ||
      serviceNames.has(`${card.practitionerId}:${card.medicalServiceName}`)) &&
    (except === "statuses" || picks.statuses.length === 0 || picks.statuses.includes(card.status))
  );
}

/** The week as the picks narrow it: their cards, and the free cells of their practitioners. */
export function narrowedWeek(week: CalendarWeek, picks: CalendarPicks): CalendarWeek {
  return {
    ...week,
    days: week.days.map((day) => ({
      ...day,
      cards: day.cards.filter((card) => passes(card, week, picks)),
      freeStarts: day.freeStarts.filter(
        (free) =>
          picks.practitioners.length === 0 || picks.practitioners.includes(free.practitionerId),
      ),
    })),
  };
}

export const weekCards = (week: CalendarWeek) => week.days.flatMap((day) => day.cards);
