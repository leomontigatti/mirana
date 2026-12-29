import { PopoverContent as PopoverPart } from "@ui-sdk/react/popover";
import { cn } from "cn";
import type { ComponentProps, ReactNode } from "react";

import { popupClassName } from "#/components/ui/popup.ts";

// A few controls that open from a button, such as a filter's choices.

export { Popover, PopoverTrigger } from "@ui-sdk/react/popover";

export const PopoverContent = ({
  className,
  ...props
}: Omit<ComponentProps<typeof PopoverPart>, "className" | "children"> & {
  className?: string;
  children: ReactNode;
}) => (
  <PopoverPart
    align="start"
    sideOffset={4}
    collisionPadding={8}
    className={cn(popupClassName, "flex w-72 flex-col gap-2.5 p-2.5 text-sm", className)}
    {...props}
  />
);
