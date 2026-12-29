import { cn } from "cn";
import { CircleAlertIcon, CircleCheckIcon, InfoIcon, TriangleAlertIcon } from "lucide-react";
import type { ComponentProps } from "react";

import { tones } from "#/components/ui/tones.ts";

// Look: shadcn/ui's alert (MIT, LICENSE-shadcn-ui.txt), with a state's colours from `tones`. Every
// alert says what kind of message it is, so `variant` has no default, and draws that kind's icon.

const icons = {
  destructive: CircleAlertIcon,
  info: InfoIcon,
  success: CircleCheckIcon,
  warning: TriangleAlertIcon,
};

/** It is read out as it appears; `role="status"` for one that should not interrupt. */
export function Alert({
  className,
  variant,
  children,
  ...props
}: ComponentProps<"div"> & { variant: keyof typeof icons }) {
  const Icon = icons[variant];
  return (
    <div
      role="alert"
      data-slot="alert"
      data-variant={variant}
      className={cn(
        "grid w-full outline-none grid-cols-[auto_1fr] items-center gap-x-2.5 gap-y-0.5 rounded-lg border px-3 py-2.5 text-sm sm:has-data-[slot=alert-action]:grid-cols-[auto_1fr_auto]",
        tones[variant].surface,
        className,
      )}
      {...props}
    >
      <Icon aria-hidden="true" className={cn("size-4", tones[variant].icon)} />
      {children}
    </div>
  );
}

export const AlertTitle = ({ className, ...props }: ComponentProps<"div">) => (
  <div data-slot="alert-title" className={cn("col-start-2 font-medium", className)} {...props} />
);

/** The title's colour, lighter. Nothing in it is clickable: that is the alert's action. */
export const AlertDescription = ({ className, ...props }: ComponentProps<"div">) => (
  <div
    data-slot="alert-description"
    className={cn("col-start-2 text-current/80", className)}
    {...props}
  />
);

/** Its buttons, `variant="link"`: at its right, or under the text on a narrow screen. */
export const AlertAction = ({ className, ...props }: ComponentProps<"div">) => (
  <div
    data-slot="alert-action"
    className={cn(
      "col-start-2 mt-1 flex flex-wrap gap-x-4 gap-y-1 *:data-[slot=button]:h-auto *:data-[slot=button]:p-0 *:data-[slot=button]:text-current sm:col-start-3 sm:row-span-2 sm:row-start-1 sm:mt-0 sm:self-center",
      className,
    )}
    {...props}
  />
);
