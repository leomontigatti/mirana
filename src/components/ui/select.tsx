import {
  Select as SelectPrimitive,
  SelectContent,
  SelectItem,
  SelectItemIndicator,
  SelectTrigger,
  SelectValue,
} from "@ui-sdk/react/select";
import { cn } from "cn";
import { CheckIcon, ChevronDownIcon, LockIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

import { useFieldRequired } from "#/components/ui/field-required.ts";
import { optionClassName, optionTickClassName, popupClassName } from "#/components/ui/popup.ts";

// Look: shadcn/ui's select (MIT, LICENSE-shadcn-ui.txt), as one component that takes its options as
// data. The list opens below the box, never over it. A read-only one is muted, with a lock.

export interface SelectOption {
  /** `""` for a named empty answer, such as `Sin condición de IVA`. */
  value: string;
  label: string;
  /** Drawn before the label, in the list and in the box, such as a dot of the option's colour. */
  mark?: ReactNode;
  disabled?: boolean;
}

export interface SelectProps {
  options: readonly SelectOption[];
  /** `""` when nothing is chosen, as text fields say it. */
  value: string;
  onValueChange: (value: string) => void;
  /** What the box says while nothing is chosen. */
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  /** Sends the choice under this name, for a form read from its `FormData`. */
  name?: string;
  id?: string;
  className?: string;
  onBlur?: ComponentProps<typeof SelectTrigger>["onBlur"];
  /** Only outside a `Field`, whose label names it. */
  "aria-label"?: string;
}

const Option = ({ mark, label }: SelectOption) => (
  <span className="flex min-w-0 items-center gap-2">
    {mark}
    <span className="truncate">{label}</span>
  </span>
);

export function Select(props: SelectProps) {
  const { options, value, placeholder, required, readOnly = false } = props;
  const fieldRequired = useFieldRequired();
  const chosen = options.find((option) => option.value === value);
  return (
    <SelectPrimitive<string>
      value={chosen?.value ?? null}
      onValueChange={(next) => props.onValueChange(next ?? "")}
      itemToLabel={(one) => options.find((option) => option.value === one)?.label ?? one}
      name={props.name}
      required={required ?? (fieldRequired && !readOnly)}
      disabled={props.disabled}
      readOnly={readOnly}
    >
      <SelectTrigger
        id={props.id}
        aria-label={props["aria-label"]}
        onBlur={props.onBlur}
        className={cn(
          "flex h-8 w-full min-w-0 items-center justify-between gap-1.5 rounded-lg border border-input bg-transparent pr-2 pl-2.5 text-base whitespace-nowrap transition-colors duration-150 outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:bg-input/50 disabled:opacity-50 aria-invalid:border-destructive not-focus-visible:aria-invalid:ring-3 not-focus-visible:aria-invalid:ring-destructive/20 data-placeholder:text-muted-foreground data-readonly:bg-sidebar data-readonly:text-muted-foreground md:text-sm dark:bg-input/30 dark:aria-invalid:border-destructive/50 dark:not-focus-visible:aria-invalid:ring-destructive/40 dark:data-readonly:bg-sidebar",
          props.className,
        )}
      >
        <SelectValue className="min-w-0 truncate text-left" placeholder={placeholder}>
          {chosen ? () => <Option {...chosen} /> : undefined}
        </SelectValue>
        {readOnly ? (
          <LockIcon aria-hidden="true" className="size-3 shrink-0" />
        ) : (
          <ChevronDownIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        )}
      </SelectTrigger>
      <SelectContent
        side="bottom"
        align="start"
        sideOffset={4}
        className={cn(
          popupClassName,
          "max-h-(--available-height) w-(--anchor-width) min-w-36 overflow-y-auto overscroll-contain p-1",
        )}
      >
        {options.map((option) => (
          <SelectItem
            key={option.value}
            value={option.value}
            label={option.label}
            disabled={option.disabled}
            className={optionClassName}
          >
            <Option {...option} />
            <SelectItemIndicator className={optionTickClassName}>
              <CheckIcon aria-hidden="true" />
            </SelectItemIndicator>
          </SelectItem>
        ))}
      </SelectContent>
    </SelectPrimitive>
  );
}
