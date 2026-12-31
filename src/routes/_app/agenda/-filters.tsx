import { useNavigate } from "@tanstack/react-router";
import { BanIcon, BuildingIcon, StethoscopeIcon, UserRoundIcon } from "lucide-react";

import { FilterButton } from "#/components/ui/filter-button.tsx";
import type { CalendarWeek, RoomChoice } from "#/organization/calendar-week.ts";

import { filterChange, roomOptions, serviceOptions } from "#/routes/_app/agenda/-filter-changes.ts";
import type { CalendarFilterId, CalendarSearch } from "#/routes/_app/agenda/-filter-changes.ts";

/**
 * The calendar's filters, in their order: the room, which it always has; the
 * practitioner and the medical service; and what no longer takes its time.
 * Each change navigates.
 */
export function CalendarFilters(props: {
  week: CalendarWeek;
  roomChoices: RoomChoice[];
  search: CalendarSearch;
}) {
  const navigate = useNavigate();
  const { week, search } = props;
  const go = (change: CalendarSearch) =>
    void navigate({ to: "/agenda", search: { ...search, ...change } });
  const pick = (id: CalendarFilterId) => (value: string | null) =>
    go(filterChange(id, value, week));
  const services = serviceOptions(week);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <FilterButton
        required
        label="Consultorio"
        icon={BuildingIcon}
        value={week.room.id}
        options={roomOptions(week.room, props.roomChoices)}
        onPick={pick("consultorio")}
      />
      {week.practitioners.length > 0 && (
        <FilterButton
          label="Profesional"
          icon={UserRoundIcon}
          value={week.filter.practitionerId}
          options={week.practitioners.map((one) => ({ value: one.id, label: one.displayName }))}
          onPick={pick("profesional")}
        />
      )}
      {services.length > 0 && (
        <FilterButton
          label="Prestación"
          icon={StethoscopeIcon}
          value={week.filter.medicalServiceId}
          options={services}
          onPick={pick("prestacion")}
        />
      )}
      <FilterButton
        label="Cancelados y ausentes"
        icon={BanIcon}
        value={search.cancelados ? "included" : null}
        options={[{ value: "included", label: "Incluidos" }]}
        onPick={(value) => go({ cancelados: value === null ? undefined : true })}
      />
    </div>
  );
}
