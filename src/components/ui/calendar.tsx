import {
  Calendar as CalendarPrimitive,
  CalendarDay,
  CalendarGrid,
  CalendarMonthSelect,
  CalendarNext,
  CalendarPrevious,
  CalendarWeekday,
  CalendarWeekdays,
  CalendarWeeks,
  CalendarYearSelect,
} from "@ui-sdk/react/calendar";
import { cn } from "cn";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { useState } from "react";
import type { ComponentProps } from "react";

import { Button } from "#/components/ui/button.tsx";
import { IconTooltip } from "#/components/ui/icon-tooltip.tsx";

// Look: shadcn/ui's calendar (MIT, LICENSE-shadcn-ui.txt), in Spanish, from Monday, with a list each
// for the month and the year: a birth date is a long way back one month at a time. The chosen day is
// `data-[selected]`: a project may have a `data-selected` variant of its own that wants `="true"`.

type Primitive = ComponentProps<typeof CalendarPrimitive>;

export interface CalendarProps extends Pick<
  Primitive,
  "defaultMonth" | "month" | "onMonthChange" | "unavailable"
> {
  /** A date `YYYY-MM-DD`, or `null`. */
  value: string | null;
  onValueChange: (value: string) => void;
  /** The first and last dates it reaches: from 120 years back to five ahead unless it says. */
  min?: string;
  max?: string;
  className?: string;
}

const selectClassName =
  "h-7 rounded-md border border-transparent bg-transparent px-1 text-sm font-medium outline-none hover:bg-muted focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 [&_option]:bg-popover [&_option]:text-popover-foreground";

export function Calendar({ value, onValueChange, min, max, className, ...props }: CalendarProps) {
  const [thisYear] = useState(() => new Date().getFullYear());
  return (
    <CalendarPrimitive
      locale="es-AR"
      weekStartsOn={1}
      weekdayFormat="two-letter"
      value={value}
      onValueChange={(next) => typeof next === "string" && onValueChange(next)}
      min={min ?? `${thisYear - 120}-01-01`}
      max={max ?? `${thisYear + 5}-12-31`}
      className={cn("flex w-fit flex-col gap-2 text-sm", className)}
      {...props}
    >
      <div className="flex items-center justify-between gap-1">
        <IconTooltip
          label="Mes anterior"
          render={
            <CalendarPrevious
              aria-label="Mes anterior"
              render={<Button variant="ghost" size="icon-sm" />}
            />
          }
        >
          <ChevronLeftIcon aria-hidden="true" />
        </IconTooltip>
        <div className="flex items-center">
          <CalendarMonthSelect aria-label="Mes" className={cn(selectClassName, "capitalize")} />
          <CalendarYearSelect aria-label="Año" className={selectClassName} />
        </div>
        <IconTooltip
          label="Mes siguiente"
          render={
            <CalendarNext
              aria-label="Mes siguiente"
              render={<Button variant="ghost" size="icon-sm" />}
            />
          }
        >
          <ChevronRightIcon aria-hidden="true" />
        </IconTooltip>
      </div>
      <CalendarGrid className="border-collapse">
        <CalendarWeekdays>
          {(index) => (
            <CalendarWeekday
              index={index}
              className="size-8 text-center text-xs font-normal text-muted-foreground"
            />
          )}
        </CalendarWeekdays>
        <CalendarWeeks>
          {(cell) => (
            <CalendarDay
              value={cell.date}
              className="relative size-8 rounded-md text-center outline-none hover:bg-muted focus-visible:z-10 focus-visible:ring-3 focus-visible:ring-ring/50 data-disabled:pointer-events-none data-disabled:opacity-40 data-outside:text-muted-foreground data-[selected]:bg-primary data-[selected]:text-primary-foreground data-[selected]:hover:bg-primary data-today:not-data-[selected]:bg-muted data-unavailable:cursor-not-allowed data-unavailable:line-through data-unavailable:opacity-40"
            />
          )}
        </CalendarWeeks>
      </CalendarGrid>
    </CalendarPrimitive>
  );
}
