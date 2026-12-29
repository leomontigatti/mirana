import { Popover, PopoverContent, PopoverTrigger } from "@ui-sdk/react/popover";
import { cn } from "cn";
import { CalendarIcon } from "lucide-react";
import { useState } from "react";
import type { ComponentProps } from "react";

import { Calendar } from "#/components/ui/calendar.tsx";
import type { CalendarProps } from "#/components/ui/calendar.tsx";
import { IconTooltip } from "#/components/ui/icon-tooltip.tsx";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "#/components/ui/input-group.tsx";
import { Input } from "#/components/ui/input.tsx";
import { popupClassName } from "#/components/ui/popup.ts";
import { dateText, isDate, shownText, timeText, typedValue } from "#/components/ui/typed-text.ts";
import type { TypedText } from "#/components/ui/typed-text.ts";

// A date typed `dd/mm/aaaa`, or picked on a calendar, and a time typed `HH:mm`: plain boxes, so every
// browser shows them alike. Neither corrects what is typed: `isDate` and `isTime` tell the form.

type BoxProps = Omit<
  ComponentProps<typeof Input>,
  "defaultValue" | "inputMode" | "onValueChange" | "type" | "value"
> & {
  /** `YYYY-MM-DD` or `HH:MM`, `""` for nothing, or text that names neither. */
  value: string;
  onValueChange: (value: string) => void;
};

/** The box's text: what is being typed, until the box loses focus or the value moves. */
function useTypedBox(kind: TypedText, { value, onValueChange, onBlur, ...props }: BoxProps) {
  const [draft, setDraft] = useState<string | null>(null);
  return {
    autoComplete: "off",
    ...props,
    type: "text",
    inputMode: "numeric" as const,
    value: shownText(kind, draft, value),
    onValueChange: (typed: string) => {
      const masked = kind.mask(typed);
      setDraft(masked);
      onValueChange(typedValue(kind, masked));
    },
    onBlur: ((event) => {
      setDraft(null);
      onBlur?.(event);
    }) satisfies BoxProps["onBlur"],
  };
}

export type DateInputProps = BoxProps & {
  /** What its calendar allows and shows. */
  calendar?: Omit<CalendarProps, "className" | "onValueChange" | "value">;
};

export function DateInput({ calendar, ...props }: DateInputProps) {
  const box = useTypedBox(dateText, props);
  const [open, setOpen] = useState(false);
  if (props.readOnly) {
    return <Input {...box} />;
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <InputGroup>
        <InputGroupInput placeholder="dd/mm/aaaa" {...box} />
        <InputGroupAddon align="inline-end">
          <IconTooltip
            label="Elegir en el calendario"
            render={
              <PopoverTrigger
                render={<InputGroupButton size="icon-xs" />}
                aria-label="Elegir en el calendario"
                disabled={props.disabled}
              />
            }
          >
            <CalendarIcon aria-hidden="true" />
          </IconTooltip>
        </InputGroupAddon>
      </InputGroup>
      <PopoverContent
        aria-label="Calendario"
        align="end"
        sideOffset={4}
        className={cn(popupClassName, "w-auto p-2")}
      >
        <Calendar
          {...calendar}
          value={isDate(props.value) ? props.value : null}
          onValueChange={(date) => {
            props.onValueChange(date);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

export type TimeInputProps = BoxProps;

export function TimeInput(props: TimeInputProps) {
  return <Input placeholder="hh:mm" {...useTypedBox(timeText, props)} />;
}
