import * as React from "react";
import { cva } from "class-variance-authority";
import { cn } from "cn";
import { CircleAlertIcon, CircleCheckIcon, InfoIcon, TriangleAlertIcon } from "lucide-react";

// Local divergences from shadcn: the layout (a grid with the icon, the text and
// `AlertAction` in a column of its own, under the text on a narrow screen) and the
// state variants follow the reference look the style guide describes. Every alert
// says what kind of message it is, so `variant` is required and has no `default`,
// and `Alert` draws that variant's one icon itself. Each state has one look,
// `alertTones`, which the badge and the toast take too. The description is the
// title's colour, lighter, and an action's button takes the title's colour.

/**
 * Each state's colours, the same in an alert, a toast and a badge: the border,
 * the tint, the text (its `-foreground`), and the icon, on it (`icon`) or on the
 * icons within (`icons`).
 */
const alertTones = {
  destructive: {
    surface:
      "border-destructive/15 bg-destructive/10 text-destructive-foreground dark:border-destructive/25 dark:bg-destructive/15",
    icon: "text-destructive",
    icons: "[&_svg]:text-destructive",
  },
  info: {
    surface: "border-info/15 bg-info/10 text-info-foreground dark:border-info/25 dark:bg-info/15",
    icon: "text-info",
    icons: "[&_svg]:text-info",
  },
  success: {
    surface:
      "border-success/15 bg-success/10 text-success-foreground dark:border-success/25 dark:bg-success/15",
    icon: "text-success",
    icons: "[&_svg]:text-success",
  },
  warning: {
    surface:
      "border-warning/15 bg-warning/10 text-warning-foreground dark:border-warning/25 dark:bg-warning/15",
    icon: "text-warning",
    icons: "[&_svg]:text-warning",
  },
};

const alertVariants = cva(
  [
    "relative grid w-full grid-cols-[0_1fr] *:data-[slot=alert-description]:text-current/80 items-center gap-y-0.5 border text-sm has-[>svg]:grid-cols-[calc(var(--spacing)*3)_1fr] [&>svg:not([class*=size-])]:size-4",
    "has-[>[data-slot=alert-title]+[data-slot=alert-description]]:[&_[data-slot=alert-action]]:sm:row-end-3",
    "has-[>[data-slot=alert-title]+[data-slot=alert-description]]:items-start",
    "has-[>[data-slot=alert-title]+[data-slot=alert-description]]:[&_svg]:translate-y-0.5",
    "rounded-lg",
    "px-3",
    "py-2.5",
    "has-[>svg]:gap-x-2.5",
  ],
  {
    variants: {
      variant: {
        destructive: alertTones.destructive.surface,
        info: alertTones.info.surface,
        success: alertTones.success.surface,
        warning: alertTones.warning.surface,
      },
    },
  },
);

const alertIcons = {
  destructive: CircleAlertIcon,
  info: InfoIcon,
  success: CircleCheckIcon,
  warning: TriangleAlertIcon,
};

type AlertVariant = keyof typeof alertIcons;

function Alert({
  className,
  variant,
  children,
  ...props
}: React.ComponentProps<"div"> & { variant: AlertVariant }) {
  const Icon = alertIcons[variant];
  return (
    <div
      data-slot="alert"
      role="alert"
      className={cn(alertVariants({ variant }), className)}
      {...props}
    >
      <Icon className={alertTones[variant].icon} aria-hidden="true" />
      {children}
    </div>
  );
}

function AlertTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-title"
      className={cn("col-start-2 min-h-4 font-medium tracking-tight", className)}
      {...props}
    />
  );
}

function AlertDescription({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-description"
      className={cn("col-start-2 text-sm text-muted-foreground [&_p]:leading-relaxed", className)}
      {...props}
    />
  );
}

function AlertAction({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-action"
      className={cn(
        "flex gap-1.5 *:data-[slot=button]:text-current max-sm:col-start-2 max-sm:mt-2 max-sm:justify-start sm:col-start-3 sm:row-start-1 sm:justify-end sm:self-center",
        className,
      )}
      {...props}
    />
  );
}

export { Alert, AlertTitle, AlertDescription, AlertAction, alertIcons, alertTones };
export type { AlertVariant };
