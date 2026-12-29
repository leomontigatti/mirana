import { Textarea as TextareaPrimitive } from "@ui-sdk/react/textarea";
import { cn } from "cn";
import type { ComponentProps } from "react";

import { useFieldRequired } from "#/components/ui/field-required.ts";
import { inputClassName, Locked, readOnlyClassName } from "#/components/ui/input.tsx";

// The input's look, over several lines, growing with its text.

export type TextareaProps = Omit<ComponentProps<typeof TextareaPrimitive>, "className"> & {
  className?: string;
};

export function Textarea({ className, required, readOnly, ...props }: TextareaProps) {
  const fieldRequired = useFieldRequired();
  const textarea = (
    <TextareaPrimitive
      className={cn(
        inputClassName,
        "field-sizing-content h-auto min-h-16 py-2",
        readOnly && [readOnlyClassName, "pr-8"],
        className,
      )}
      readOnly={readOnly}
      required={required ?? (fieldRequired && !readOnly)}
      {...props}
    />
  );
  return readOnly ? <Locked>{textarea}</Locked> : textarea;
}
