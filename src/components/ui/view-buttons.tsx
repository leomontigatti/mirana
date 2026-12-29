import { Toggle, ToggleGroup } from "@ui-sdk/react/toggle";
import { cn } from "cn";

import { Badge } from "#/components/ui/badge.tsx";
import { buttonVariants } from "#/components/ui/button.tsx";

export interface View<T extends string> {
  value: T;
  label: string;
  /** How many it holds, shown when there are any. */
  count?: number;
  /** What it holds asks for attention, such as unread messages. */
  isUrgent?: boolean;
}

/** The few views a list switches between all the time, one of them always on. */
export function ViewButtons<T extends string>(props: {
  label: string;
  views: readonly View<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <ToggleGroup
      aria-label={props.label}
      deselectable={false}
      value={[props.value]}
      onValueChange={(values) => {
        const next = props.views.find(({ value }) => values.includes(value));
        if (next) {
          props.onChange(next.value);
        }
      }}
      className="flex flex-wrap gap-1"
    >
      {props.views.map(({ value, label, count = 0, isUrgent }) => (
        <Toggle
          key={value}
          value={value}
          className={cn(
            buttonVariants({ variant: "outline", size: "sm" }),
            "aria-pressed:bg-muted dark:aria-pressed:bg-input/60",
          )}
        >
          {label}
          {count > 0 && <Badge variant={isUrgent ? "primary" : "secondary"}>{count}</Badge>}
        </Toggle>
      ))}
    </ToggleGroup>
  );
}
