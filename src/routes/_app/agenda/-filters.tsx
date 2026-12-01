import { useNavigate } from "@tanstack/react-router";
import { BuildingIcon, CircleDotIcon, StethoscopeIcon, UserRoundIcon } from "lucide-react";

import { FilterBar } from "#/components/filter-bar.tsx";
import type { FilterGroup } from "#/components/filter-groups.ts";
import { appointmentStatusLabels } from "#/lib/appointment-statuses.ts";
import { appointmentStatuses } from "#/lib/appointments.ts";
import type { AppointmentStatus } from "#/lib/appointments.ts";
import type {
  CalendarAppointment,
  CalendarWeek,
  RoomChoice,
} from "#/organization/calendar-week.ts";

import {
  filterChange,
  passes,
  picksOf,
  roomOptions,
  serviceOptions,
  weekCards,
} from "#/routes/_app/agenda/-filter-changes.ts";
import type {
  CalendarFilterId,
  CalendarPicks,
  CalendarSearch,
} from "#/routes/_app/agenda/-filter-changes.ts";

// PROTOTYPE LEO-37. The calendar's filters, in their order: the room, required
// and single; then the practitioner, the medical service and the status, each a
// set. Each value counts the week's appointments it would show. Each change navigates.

const count = <T,>(items: T[], matches: (item: T) => boolean) => items.filter(matches).length;

function filterGroups(
  week: CalendarWeek,
  roomChoices: RoomChoice[],
  roomCards: Record<string, CalendarAppointment[]>,
  picks: CalendarPicks,
): FilterGroup[] {
  const cards = weekCards(week);
  const facet = (except: "practitioners" | "services" | "statuses") =>
    cards.filter((card) => passes(card, week, picks, except));
  const byPractitioner = facet("practitioners");
  const byService = facet("services");
  const byStatus = facet("statuses");
  const services = new Map(week.medicalServices.map((one) => [one.id, one]));
  return [
    {
      id: "consultorio",
      label: "Consultorio",
      icon: BuildingIcon,
      required: true,
      single: true,
      values: [week.room.id],
      options: roomOptions(week.room, roomChoices).map((option) => ({
        ...option,
        count: count(
          option.value === week.room.id ? cards : (roomCards[option.value] ?? []),
          (card) => picks.statuses.length === 0 || picks.statuses.includes(card.status),
        ),
      })),
    },
    {
      id: "profesional",
      label: "Profesional",
      icon: UserRoundIcon,
      values: picks.practitioners,
      options: week.practitioners.map((one) => ({
        value: one.id,
        label: one.displayName,
        count: count(byPractitioner, (card) => card.practitionerId === one.id),
      })),
    },
    {
      id: "prestacion",
      label: "Prestación",
      icon: StethoscopeIcon,
      values: picks.services,
      options: serviceOptions(week, picks.practitioners).map((option) => {
        const service = services.get(option.value);
        return {
          ...option,
          count: count(
            byService,
            (card) =>
              card.practitionerId === service?.practitionerId &&
              card.medicalServiceName === service.name,
          ),
        };
      }),
    },
    {
      id: "estado",
      label: "Estado",
      icon: CircleDotIcon,
      values: picks.statuses,
      options: appointmentStatuses.map((status: AppointmentStatus) => ({
        value: status,
        label: appointmentStatusLabels[status],
        count: count(byStatus, (card) => card.status === status),
      })),
    },
  ];
}

export function CalendarFilters(props: {
  week: CalendarWeek;
  roomChoices: RoomChoice[];
  roomCards: Record<string, CalendarAppointment[]>;
  search: CalendarSearch;
}) {
  const navigate = useNavigate();
  const { week, search } = props;
  const picks = picksOf(search);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <FilterBar
        groups={filterGroups(week, props.roomChoices, props.roomCards, picks)}
        onChange={(id, values) =>
          void navigate({
            to: "/agenda",
            search: { ...search, ...filterChange(id as CalendarFilterId, values, week, picks) },
          })
        }
      />
    </div>
  );
}
