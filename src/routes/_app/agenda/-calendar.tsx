import { Button as ButtonPart } from "@ui-sdk/react/button";
import { cn } from "cn";
import { ZapIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "#/components/ui/button.tsx";
import { layoutCells, layoutDay } from "#/lib/calendar-layout.ts";
import type { PlacedBlock } from "#/lib/calendar-layout.ts";
import { activeAppointmentStatuses } from "#/lib/appointments.ts";
import { practitionerColorClasses } from "#/lib/practitioner-colors.ts";
import { weekdayLabels, weekdayOf } from "#/lib/schedules.ts";
import type { TimeRange } from "#/lib/time-ranges.ts";
import type {
  BusyAppointment,
  CalendarAppointment,
  CalendarDay,
} from "#/organization/calendar-week.ts";

import { StatusIcon } from "#/routes/_app/agenda/-status.tsx";
import { formatLocalDate, formatTime, practiceTimeZone } from "#/lib/dates.ts";

// The calendar's pieces (docs/domain/appointments.md § Calendar): the time
// axis, and a day's column of 30-minute cells, white and bookable where free,
// under its cards, which sit side by side and never overlap.

/** The height of a minute on the calendar, in pixels: a 30-minute cell is 48 px. */
const minuteHeight = 1.6;

/** A length in minutes as the pixels it is drawn at on the calendar. */
function px(minutes: number): string {
  return `${minutes * minuteHeight}px`;
}

interface InLane {
  lane: number;
  lanes: number;
}

/** Where a lane starts, as a share of the column's width. */
function laneLeft(placed: InLane): string {
  return `${(placed.lane / placed.lanes) * 100}%`;
}

/** A lane's width, as a share of the column's. */
function laneWidth(placed: InLane): string {
  return `${100 / placed.lanes}%`;
}

function offsetOf(instant: Date, view: TimeRange) {
  return (+instant - +view.start) / 60_000;
}

/** The time axis at the calendar's left: each row's start, on its line. */
export function TimeAxis(props: { view: TimeRange }) {
  const { view } = props;
  return (
    <div className="w-14 shrink-0 border-r">
      <div className="h-10 border-b" />
      <div className="relative h-(--height)" style={{ "--height": px(offsetOf(view.end, view)) }}>
        {layoutCells(view, []).map((row) => (
          <span
            key={row.top}
            className="text-muted-foreground bg-background absolute top-(--top) right-2 -translate-y-1/2 px-0.5 text-xs"
            style={{ "--top": px(row.top) }}
          >
            {formatTime(row.start, practiceTimeZone)}
          </span>
        ))}
      </div>
    </div>
  );
}

/** The grid's border at its height, empty: what stands in for it until the browser draws it. */
export function WeekGridFrame(props: { view: TimeRange }) {
  const { view } = props;
  return (
    <div className="rounded-xl border">
      <div className="h-10 border-b" />
      <div className="h-(--height)" style={{ "--height": px(offsetOf(view.end, view)) }} />
    </div>
  );
}

/** A free cell clicked: its start and the practitioner free from it. */
export interface PickedCell {
  start: Date;
  practitionerId: string;
}

/**
 * One day of the week: a stack of 30-minute cells, white and bookable where a
 * practitioner is free, grey elsewhere, under the day's appointments in lanes.
 */
export function DayColumn(props: {
  title: ReactNode;
  day: CalendarDay;
  view: TimeRange;
  onPick: (cell: PickedCell) => void;
  onOpen: (appointment: CalendarAppointment) => void;
}) {
  const { day, view } = props;
  const byId = new Map(day.cards.map((card) => [card.id, card]));
  const busyById = new Map(day.busy.map((card) => [card.id, card]));
  const placed = layoutDay(view, day.freeStarts, [...day.cards, ...day.busy]);
  const dateLabel = `${weekdayLabels.get(weekdayOf(day.date))} ${formatLocalDate(day.date)}`;

  return (
    <div className="min-w-32 flex-1 border-r last:border-r-0">
      <div className="flex h-10 items-center border-b px-2 text-sm font-medium whitespace-nowrap">
        {props.title}
      </div>
      <div className="relative h-(--height)" style={{ "--height": px(offsetOf(view.end, view)) }}>
        {placed.cells.map(({ start, top, height, free: [free], lane, lanes }) => (
          <div
            key={top}
            className={cn(
              "absolute inset-x-0 top-(--top) h-(--height) border-t",
              free ? "bg-background" : "bg-sidebar",
            )}
            style={{ "--top": px(top), "--height": px(height) }}
          >
            {free && (
              <Button
                variant="ghost"
                className="absolute left-(--left) h-full w-(--width)"
                style={{
                  "--left": laneLeft({ lane, lanes }),
                  "--width": laneWidth({ lane, lanes }),
                }}
                aria-label={`Dar turno el ${dateLabel} a las ${formatTime(start, practiceTimeZone)}`}
                onClick={() => props.onPick({ start, practitionerId: free.practitionerId })}
              />
            )}
          </div>
        ))}
        {placed.cards.flatMap((block) => {
          const appointment = byId.get(block.id);
          if (appointment) {
            return [
              <AppointmentCard
                key={block.id}
                block={block}
                appointment={appointment}
                onOpen={props.onOpen}
              />,
            ];
          }
          const busy = busyById.get(block.id);
          return busy ? [<BusyCard key={block.id} block={block} appointment={busy} />] : [];
        })}
      </div>
    </div>
  );
}

const activeStatuses: readonly string[] = activeAppointmentStatuses;

/**
 * An appointment in its practitioner's colour: its status as an icon, the
 * time, the patient and the medical service. Cancelled and no-show ones,
 * drawn only when asked for, are faded; an overbooking is dashed and marked.
 */
function AppointmentCard(props: {
  block: PlacedBlock;
  appointment: CalendarAppointment;
  onOpen: (appointment: CalendarAppointment) => void;
}) {
  const { block, appointment: card } = props;
  return (
    <CardFrame
      block={block}
      color={card.color}
      className={cn(
        "hover:bg-muted",
        card.overbooking && "border-dashed",
        !activeStatuses.includes(card.status) && "opacity-50",
      )}
      title={card.receptionNote ?? undefined}
    >
      <div className="flex min-w-0 flex-1 flex-col items-start px-1.5 py-0.5">
        <CardHeading appointment={card} onOpen={props.onOpen} />
        <span className="text-muted-foreground max-w-full truncate">
          {card.medicalServiceName} · {card.practitionerName}
        </span>
      </div>
    </CardFrame>
  );
}

/**
 * Another practitioner's appointment, read-only: its practitioner's colour,
 * the time and the patient, and nothing to open.
 */
function BusyCard(props: { block: PlacedBlock; appointment: BusyAppointment }) {
  const { block, appointment: card } = props;
  return (
    <CardFrame block={block} color={card.color} className="text-muted-foreground">
      <span className="truncate px-1.5 py-0.5">
        {formatTime(card.start, practiceTimeZone)} {card.patientName}
      </span>
    </CardFrame>
  );
}

/** A card's box in its lane, with its practitioner's colour down the left. */
function CardFrame(props: {
  block: PlacedBlock;
  color: CalendarAppointment["color"];
  className?: string;
  title?: string;
  children: ReactNode;
}) {
  const { block } = props;
  return (
    <div
      className={cn(
        "bg-background absolute top-(--top) left-(--left) flex h-(--height) w-(--width) overflow-hidden rounded-md border text-xs",
        props.className,
      )}
      style={{
        "--top": px(block.top),
        "--height": px(block.height),
        "--left": laneLeft(block),
        "--width": laneWidth(block),
      }}
      title={props.title}
    >
      <div className={cn("w-1 shrink-0", practitionerColorClasses[props.color])} />
      {props.children}
    </div>
  );
}

/** The button that opens the appointment, from any point of its card: its status, overbooking mark, time and patient. */
function CardHeading(props: {
  appointment: CalendarAppointment;
  onOpen: (appointment: CalendarAppointment) => void;
}) {
  const { appointment: card } = props;
  return (
    <ButtonPart
      className="flex max-w-full items-center gap-1 font-medium outline-none after:absolute after:inset-0 after:rounded-md focus-visible:after:ring-3 focus-visible:after:ring-ring/50 focus-visible:after:ring-inset [&_svg]:size-3 [&_svg]:shrink-0"
      onClick={() => props.onOpen(card)}
    >
      <StatusIcon status={card.status} />
      {card.overbooking && <ZapIcon role="img" aria-label="Sobreturno" />}
      <span className="truncate">
        {formatTime(card.start, practiceTimeZone)} {card.patientName}
      </span>
    </ButtonPart>
  );
}
