import { TooltipContent as TooltipPart, Tooltip as TooltipRoot } from "@ui-sdk/react/tooltip";
import { cn } from "cn";
import type { ComponentProps, ReactNode } from "react";

import { tooltipClassName } from "#/components/ui/popup.ts";

// The words of something drawn. A button with only an icon takes IconTooltip, made of these.

export { TooltipTrigger } from "@ui-sdk/react/tooltip";

/** Waits 0.3s, so a pointer that only crosses the button opens nothing. */
export const Tooltip = (props: Omit<ComponentProps<typeof TooltipRoot>, "delay">) => (
  <TooltipRoot delay={300} {...props} />
);

export const TooltipContent = ({
  className,
  ...props
}: Omit<ComponentProps<typeof TooltipPart>, "className" | "children"> & {
  className?: string;
  children: ReactNode;
}) => (
  <TooltipPart
    sideOffset={4}
    collisionPadding={8}
    className={cn(tooltipClassName, className)}
    {...props}
  />
);
