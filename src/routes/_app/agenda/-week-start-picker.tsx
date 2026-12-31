import { ChevronLeftIcon, ChevronRightIcon, CircleAlertIcon } from "lucide-react";
import { skipToken, useQuery } from "@tanstack/react-query";
import { useRouteContext } from "@tanstack/react-router";
import { tz } from "@date-fns/tz";
import { format } from "date-fns";
import { useId, useState } from "react";
import type { ReactNode } from "react";

import { Alert, AlertAction, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { IconTooltip } from "#/components/ui/icon-tooltip.tsx";
import { useHiddenEdges } from "#/hooks/use-hidden-edges.ts";
import { firstFreeWeek, freeWeekOf, freeWeekQueryOf, shownFreeDay } from "#/lib/booking-draft.ts";
import type { PickedStart } from "#/lib/booking-draft.ts";
import { formatMonth, practiceTimeZone } from "#/lib/dates.ts";
import { shiftDate, weekdayLabels, weekdayOf } from "#/lib/schedules.ts";
import { getFreeTimes } from "#/server/availability.functions.ts";
import { cn } from "cn";

// A free time picked in two taps: a day of the week, each with how many free
// times it has, then one of that day's times. The week moves with the arrows,
// never before this one.

const dayName = (date: string) => (weekdayLabels.get(weekdayOf(date)) ?? "").slice(0, 3);
const dayNumber = (date: string) => Number(date.slice(8));
const monthName = (date: string) => (formatMonth(date.slice(0, 7)).split(" ")[0] ?? "").slice(0, 3);

/** `8 – 12 dic`, or `29 dic – 2 ene` across months. */
function weekLabel(first: string, last: string): string {
  return monthName(first) === monthName(last)
    ? `${dayNumber(first)} – ${dayNumber(last)} ${monthName(last)}`
    : `${dayNumber(first)} ${monthName(first)} – ${dayNumber(last)} ${monthName(last)}`;
}

type FreeDay = ReturnType<typeof freeWeekOf>[number];

/** Under a day: how many free times it has, or why none. */
function dayNote(day: FreeDay): string {
  const count = day.starts.length;
  if (count > 0) {
    return count === 1 ? "1 libre" : `${count} libres`;
  }
  return day.past ? "Pasado" : "Sin lugar";
}

const dateOf = (start: Date) => format(start, "yyyy-MM-dd", { in: tz(practiceTimeZone) });

interface WeekStartPickerProps {
  practitionerId: string;
  durationMinutes: string;
  /** A reschedule's own appointment, which does not block its times. */
  appointmentId?: string;
  /** The date the first week shown holds. */
  fromDate: string;
  picked: PickedStart | null;
  /** Why the form was refused about its time. */
  problem: string | undefined;
  onPick: (start: PickedStart) => void;
}

/** The week shown and its days, the day open in it, and how to move both. */
function useFreeWeek(props: WeekStartPickerProps) {
  const { viewer } = useRouteContext({ from: "/_app" });
  const [openedAt] = useState(() => Date.now());
  const pickedDate = props.picked && dateOf(props.picked.start);
  const [week, setWeek] = useState(() => firstFreeWeek(pickedDate ?? props.fromDate, openedAt));
  const [chosenDate, setChosenDate] = useState<string | null>(null);
  const query = freeWeekQueryOf({ ...props, week });
  const { data, dataUpdatedAt, isError, refetch } = useQuery({
    queryKey: ["freeTimes", viewer.organizationId, viewer.userId, query],
    queryFn: query ? () => getFreeTimes({ data: query }) : skipToken,
  });
  // As of the last read: a dialog left open reads again, and drops what went by.
  const now = Math.max(dataUpdatedAt, openedAt);
  const days = freeWeekOf(week, data?.ok ? data.freeStarts : [], now);
  return {
    week,
    days,
    day: shownFreeDay(days, [chosenDate, pickedDate]),
    loading: data === undefined,
    unknown: data?.ok === false,
    failed: data === undefined && isError,
    retry: () => void refetch(),
    first: week === firstFreeWeek(shiftDate(week, -7), now),
    show: setChosenDate,
    move: (by: number) => {
      setWeek((current) => shiftDate(current, by));
      setChosenDate(null);
    },
  };
}

type FreeWeek = ReturnType<typeof useFreeWeek>;

export function WeekStartPicker(props: WeekStartPickerProps) {
  const free = useFreeWeek(props);
  const failed = free.failed || free.unknown;
  return (
    <StartGroup problem={props.problem}>
      <WeekHeading free={free} />
      {failed ? (
        <FailedWeek onRetry={free.retry} />
      ) : (
        <WeekDays free={free} picked={props.picked} onPick={props.onPick} />
      )}
    </StartGroup>
  );
}

/** In place of a week that did not load; the arrows still move to another. */
function FailedWeek({ onRetry }: { onRetry: () => void }) {
  return (
    <Alert variant="destructive">
      <AlertTitle>No pudimos cargar los horarios libres</AlertTitle>
      <AlertDescription>Revisá la conexión y probá de nuevo.</AlertDescription>
      <AlertAction>
        <Button variant="link" onClick={onRetry}>
          Reintentar
        </Button>
      </AlertAction>
    </Alert>
  );
}

/** The week's days, and the free times of the one shown. */
function WeekDays(props: Pick<WeekStartPickerProps, "picked" | "onPick"> & { free: FreeWeek }) {
  const { free } = props;
  const edges = useHiddenEdges<HTMLDivElement>("inline");
  return (
    <>
      {/* A narrow dialog scrolls the days rather than squeezing them, faded where more are hidden. */}
      <div data-slot="fading-row" className="no-scrollbar flex gap-1.5 overflow-x-auto" {...edges}>
        {free.days.map((day) => (
          <DayButton
            key={day.date}
            day={day}
            shown={day === free.day}
            loading={free.loading}
            onShow={() => free.show(day.date)}
          />
        ))}
      </div>
      {free.day ? (
        <DayStarts day={free.day} picked={props.picked} onPick={props.onPick} />
      ) : (
        !free.loading && (
          <p className="text-muted-foreground text-sm">
            No hay horarios libres esta semana. Probá con la siguiente.
          </p>
        )
      )}
    </>
  );
}

function WeekHeading({ free }: { free: FreeWeek }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-sm font-medium">Horarios libres</span>
      <div className="flex items-center gap-1">
        <IconTooltip
          label="Semana anterior"
          render={
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Semana anterior"
              disabled={free.first}
              onClick={() => free.move(-7)}
            />
          }
        >
          <ChevronLeftIcon aria-hidden="true" />
        </IconTooltip>
        <span className="text-muted-foreground min-w-24 text-center text-sm">
          {weekLabel(free.week, free.days.at(-1)?.date ?? free.week)}
        </span>
        <IconTooltip
          label="Semana siguiente"
          render={
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Semana siguiente"
              onClick={() => free.move(7)}
            />
          }
        >
          <ChevronRightIcon aria-hidden="true" />
        </IconTooltip>
      </div>
    </div>
  );
}

function DayButton(props: { day: FreeDay; shown: boolean; loading: boolean; onShow: () => void }) {
  const { day } = props;
  const full = day.starts.length === 0;
  return (
    <Button
      variant={props.shown ? "secondary" : "outline"}
      size="lg"
      disabled={full}
      aria-pressed={props.shown}
      onClick={props.onShow}
      className="h-auto min-w-24 flex-1"
    >
      <span className="flex flex-col items-center gap-0.5 py-2.5">
        <span className={cn("font-medium", full && "text-muted-foreground")}>
          {dayName(day.date)} {dayNumber(day.date)}
        </span>
        <span className="text-muted-foreground text-xs">{props.loading ? "…" : dayNote(day)}</span>
      </span>
    </Button>
  );
}

function DayStarts(props: {
  day: FreeDay;
  picked: PickedStart | null;
  onPick: (start: PickedStart) => void;
}) {
  const pickedAt = props.picked?.start.getTime();
  return (
    <div className="flex flex-wrap gap-1.5">
      {props.day.starts.map((start) => {
        const picked = start.start.getTime() === pickedAt;
        return (
          <Button
            key={+start.start}
            variant={picked ? "default" : "outline"}
            aria-pressed={picked}
            className="min-w-16"
            title={start.roomName}
            onClick={() => props.onPick(start)}
          >
            {start.time}
          </Button>
        );
      })}
    </div>
  );
}

/** The form's `start`: what picks it, and its problem. Focus comes here when it is refused, as to a field. */
function StartGroup(props: { problem: string | undefined; children: ReactNode }) {
  const id = useId();
  return (
    <div
      role="group"
      aria-label="Horario"
      tabIndex={-1}
      aria-invalid={props.problem !== undefined}
      aria-describedby={props.problem && id}
      className="flex min-w-0 flex-col gap-4 outline-none"
    >
      {props.children}
      {props.problem && (
        <p id={id} className="text-destructive flex items-start gap-1.5 text-sm">
          <CircleAlertIcon aria-hidden="true" className="mt-0.75 size-3.5 shrink-0" />
          {props.problem}
        </p>
      )}
    </div>
  );
}
