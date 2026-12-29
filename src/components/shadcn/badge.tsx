import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";

import { alertTones } from "#/components/shadcn/alert.tsx";

// Local divergences from shadcn: the shape and focus ring follow the reference
// look the style guide describes; a state's variant takes the alert's colours for
// that state (`alertTones`), so a badge, an alert and a toast of one state match;
// and `variant` is required, one of those the style guide's badge table names.

const badgeVariants = cva(
  [
    "relative inline-flex h-5 w-fit min-w-5 shrink-0 items-center justify-center gap-1 rounded-sm border border-transparent px-1.25 py-0.5 text-xs font-medium whitespace-nowrap transition-shadow outline-none",
    "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50",
    "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*=size-])]:size-3",
  ],
  {
    variants: {
      variant: {
        secondary: "bg-secondary text-secondary-foreground",
        outline: "border-border bg-transparent dark:bg-input/32",
        destructive: [alertTones.destructive.surface, alertTones.destructive.icons],
        info: [alertTones.info.surface, alertTones.info.icons],
        success: [alertTones.success.surface, alertTones.success.icons],
        warning: [alertTones.warning.surface, alertTones.warning.icons],
      },
    },
  },
);

function Badge({
  className,
  variant,
  render,
  ...props
}: useRender.ComponentProps<"span"> & {
  variant: NonNullable<VariantProps<typeof badgeVariants>["variant"]>;
}) {
  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(
      {
        className: cn(badgeVariants({ variant }), className),
      },
      props,
    ),
    render,
    state: {
      slot: "badge",
      variant,
    },
  });
}

export { Badge, badgeVariants };
