import {
  Checkbox as CheckboxPrimitive,
  CheckboxGroup as CheckboxGroupPrimitive,
  CheckboxIndicator,
} from "@ui-sdk/react/checkbox";
import { cn } from "cn";
import { CheckIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

// Look: shadcn/ui's checkbox (MIT, LICENSE-shadcn-ui.txt): a small square that catches a press well
// past its edge. Its caption is part of it, and presses it too.

export interface CheckboxProps extends Omit<
  ComponentProps<typeof CheckboxPrimitive>,
  "checked" | "children" | "className" | "defaultChecked" | "onCheckedChange"
> {
  checked?: boolean;
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  /** The caption, which names it. Without one it needs an `aria-label`. */
  children?: ReactNode;
  className?: string;
}

export function Checkbox({ children, className, onCheckedChange, ...props }: CheckboxProps) {
  const box = (
    <CheckboxPrimitive
      className={cn(
        "relative flex size-4 shrink-0 items-center justify-center rounded-[4px] border border-input transition-colors duration-150 outline-none after:absolute after:-inset-x-3 after:-inset-y-2 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive not-focus-visible:aria-invalid:ring-3 not-focus-visible:aria-invalid:ring-destructive/20 data-checked:border-primary data-checked:bg-primary data-checked:text-primary-foreground dark:bg-input/30 dark:aria-invalid:border-destructive/50 dark:not-focus-visible:aria-invalid:ring-destructive/40 dark:data-checked:bg-primary",
        children === undefined ? className : "mt-0.5",
      )}
      onCheckedChange={onCheckedChange && ((checked) => onCheckedChange(checked === true))}
      {...props}
    >
      <CheckboxIndicator className="grid place-content-center text-current">
        <CheckIcon aria-hidden="true" className="size-3.5" />
      </CheckboxIndicator>
    </CheckboxPrimitive>
  );
  return children === undefined ? (
    box
  ) : (
    <label
      className={cn(
        "flex w-fit items-start gap-2 text-sm select-none has-data-disabled:cursor-not-allowed has-data-disabled:opacity-50",
        className,
      )}
    >
      {box}
      <span className="min-w-0">{children}</span>
    </label>
  );
}

export type CheckboxGroupProps = Omit<
  ComponentProps<typeof CheckboxGroupPrimitive<string>>,
  "className"
> & { className?: string };

/** Checkboxes that answer one question, each with its `value`. A `FieldSet` around it asks it. */
export function CheckboxGroup({ className, ...props }: CheckboxGroupProps) {
  return (
    <CheckboxGroupPrimitive<string> className={cn("flex flex-col gap-3", className)} {...props} />
  );
}
