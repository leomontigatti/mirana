import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";
import type { ComponentProps } from "react";

import { tones } from "#/components/ui/tones.ts";

// Look: shadcn/ui's badge (MIT, LICENSE-shadcn-ui.txt), with a state's colours from `tones`, so
// a badge, an alert and a toast of one state match. `variant` has no default: each use says
// what its colour means. A badge is never pressed: what is pressed is a button.

const badgeVariants = cva(
  "inline-flex h-5 w-fit min-w-5 shrink-0 items-center justify-center gap-1 rounded-sm border border-transparent px-1.25 py-0.5 text-xs font-medium whitespace-nowrap [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*=size-])]:size-3",
  {
    variants: {
      variant: {
        /** What asks for attention with no state of its own, such as a count of unread messages. */
        primary: "bg-primary text-primary-foreground",
        secondary: "bg-secondary text-secondary-foreground",
        outline: "border-border bg-transparent dark:bg-input/32",
        destructive: [tones.destructive.surface, tones.destructive.icons],
        info: [tones.info.surface, tones.info.icons],
        success: [tones.success.surface, tones.success.icons],
        warning: [tones.warning.surface, tones.warning.icons],
      },
    },
  },
);

export type BadgeVariant = NonNullable<VariantProps<typeof badgeVariants>["variant"]>;

export function Badge({
  className,
  variant,
  ...props
}: ComponentProps<"span"> & { variant: BadgeVariant }) {
  return (
    <span
      data-slot="badge"
      data-variant={variant}
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  );
}
