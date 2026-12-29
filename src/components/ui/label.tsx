import { Label as LabelPrimitive } from "@ui-sdk/react/label";
import { cn } from "cn";
import type { ComponentProps } from "react";

// Look: shadcn/ui's label (MIT, LICENSE-shadcn-ui.txt), with room between its lines when it wraps.

export type LabelProps = Omit<ComponentProps<typeof LabelPrimitive>, "className"> & {
  className?: string;
};

export function Label({ className, ...props }: LabelProps) {
  return (
    <LabelPrimitive
      className={cn(
        "flex items-center gap-2 text-sm leading-snug font-medium select-none group-data-disabled:pointer-events-none group-data-disabled:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50 peer-data-disabled:cursor-not-allowed peer-data-disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}
