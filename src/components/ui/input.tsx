import { Input as InputPrimitive } from "@ui-sdk/react/input";
import { cn } from "cn";
import { LockIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

import { useFieldRequired } from "#/components/ui/field-required.ts";

// Look: shadcn/ui's input (MIT, LICENSE-shadcn-ui.txt). A wrong field keeps its red border when
// it has the focus, and takes the grey ring, so the focus still shows. Text is 16px on a phone:
// under that, iOS zooms in on focus. A read-only one is muted, with a lock.

/** The field's look, for another control drawn as one, such as a combobox's box. */
export const inputClassName =
  "h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-base transition-colors duration-150 outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:bg-input/50 disabled:opacity-50 aria-invalid:border-destructive not-focus-visible:aria-invalid:ring-3 not-focus-visible:aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30 dark:disabled:bg-input/80 dark:aria-invalid:border-destructive/50 dark:not-focus-visible:aria-invalid:ring-destructive/40";

/** What cannot change here: muted, on the sidebar's background. Its lock goes beside it. */
export const readOnlyClassName = "bg-sidebar text-muted-foreground dark:bg-sidebar";

/** A small lock at the end of a box's first line. */
export const Locked = (props: { children: ReactNode }) => (
  <div className="relative w-full">
    {props.children}
    <LockIcon
      aria-hidden="true"
      className="pointer-events-none absolute top-2.5 right-2.5 size-3 text-muted-foreground"
    />
  </div>
);

export type InputProps = Omit<ComponentProps<typeof InputPrimitive>, "className"> & {
  className?: string;
};

export function Input({ className, required, readOnly, ...props }: InputProps) {
  const fieldRequired = useFieldRequired();
  const input = (
    <InputPrimitive
      className={cn(inputClassName, readOnly && [readOnlyClassName, "pr-8"], className)}
      readOnly={readOnly}
      required={required ?? (fieldRequired && !readOnly)}
      {...props}
    />
  );
  return readOnly ? <Locked>{input}</Locked> : input;
}
