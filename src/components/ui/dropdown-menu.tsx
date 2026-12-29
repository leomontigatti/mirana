import { MenuContent, MenuGroupLabel, MenuItem, MenuSeparator } from "@ui-sdk/react/menu";
import { cn } from "cn";
import type { ComponentProps, ReactNode } from "react";

import { popupClassName } from "#/components/ui/popup.ts";

// What can be done from here, each with its icon; what takes something away goes last, in red,
// after a line. Look: shadcn/ui's dropdown menu (MIT, LICENSE-shadcn-ui.txt).

export {
  Menu as DropdownMenu,
  MenuGroup as DropdownMenuGroup,
  MenuTrigger as DropdownMenuTrigger,
} from "@ui-sdk/react/menu";

type Styled<Part> = Omit<Part, "className" | "children"> & {
  className?: string;
  children: ReactNode;
};

export const DropdownMenuContent = ({
  className,
  ...props
}: Styled<ComponentProps<typeof MenuContent>>) => (
  <MenuContent
    align="start"
    sideOffset={4}
    collisionPadding={8}
    className={cn(
      popupClassName,
      "max-h-(--available-height) min-w-[max(8rem,var(--anchor-width))] overflow-x-hidden overflow-y-auto overscroll-contain p-1",
      className,
    )}
    {...props}
  />
);

export const DropdownMenuItem = ({
  className,
  destructive = false,
  ...props
}: Styled<ComponentProps<typeof MenuItem>>) => (
  <MenuItem
    destructive={destructive}
    className={cn(
      "relative flex cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-1 text-sm outline-none select-none pointer-coarse:py-2 data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
      destructive
        ? "text-destructive data-highlighted:bg-destructive/10 dark:data-highlighted:bg-destructive/20"
        : "data-highlighted:bg-accent data-highlighted:text-accent-foreground",
      className,
    )}
    {...props}
  />
);

/** Names its `DropdownMenuGroup`. */
export const DropdownMenuGroupLabel = ({
  className,
  ...props
}: Styled<ComponentProps<typeof MenuGroupLabel>>) => (
  <MenuGroupLabel
    className={cn("px-1.5 py-1 text-xs font-medium text-muted-foreground", className)}
    {...props}
  />
);

export const DropdownMenuSeparator = () => <MenuSeparator className="-mx-1 my-1 h-px bg-border" />;
