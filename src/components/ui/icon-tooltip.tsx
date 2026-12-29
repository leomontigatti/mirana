import type { ComponentProps, ReactNode } from "react";

import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";

/** Says what a button with only an icon does, over it: `render` is the button, `children` its icon. */
export const IconTooltip = (props: {
  label: string;
  render: ComponentProps<typeof TooltipTrigger>["render"];
  children: ReactNode;
}) => (
  <Tooltip>
    <TooltipTrigger render={props.render}>{props.children}</TooltipTrigger>
    <TooltipContent>{props.label}</TooltipContent>
  </Tooltip>
);
