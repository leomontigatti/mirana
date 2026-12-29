import {
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@ui-sdk/react/dialog";
import { cn } from "cn";
import { XIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

import { Button } from "#/components/ui/button.tsx";
import { IconTooltip } from "#/components/ui/icon-tooltip.tsx";
import { backdropClassName } from "#/components/ui/overlay.ts";

// Something beside the page, on a screen without room for it: to read or to pick from, never a
// form, so a click outside closes it. Look: shadcn/ui's sheet (MIT, LICENSE-shadcn-ui.txt).

export { Dialog as Sheet, DialogTrigger as SheetTrigger } from "@ui-sdk/react/dialog";

const sides = {
  left: "left-0 border-r data-ending-style:-translate-x-10 data-starting-style:-translate-x-10",
  right: "right-0 border-l data-ending-style:translate-x-10 data-starting-style:translate-x-10",
};

export function SheetContent(
  props: Omit<ComponentProps<typeof DialogContent>, "className" | "children"> & {
    side?: keyof typeof sides;
    /** Without its ✕, when what it holds closes it. */
    hideClose?: boolean;
    className?: string;
    children: ReactNode;
  },
) {
  const { side = "right", hideClose = false, className, children, ...rest } = props;
  return (
    <>
      <DialogBackdrop className={cn(backdropClassName, "duration-150")} />
      <DialogContent
        className={cn(
          "fixed inset-y-0 z-50 flex h-full w-3/4 flex-col gap-4 overscroll-contain bg-popover bg-clip-padding text-sm text-popover-foreground shadow-lg outline-none transition-[opacity,translate] duration-200 ease-in-out motion-reduce:transition-none data-ending-style:opacity-0 data-starting-style:opacity-0 sm:max-w-sm",
          sides[side],
          className,
        )}
        {...rest}
      >
        {children}
        {!hideClose && (
          <IconTooltip
            label="Cerrar"
            render={
              <DialogClose
                render={
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Cerrar"
                    className="absolute top-3 right-3 z-10"
                  />
                }
              />
            }
          >
            <XIcon aria-hidden />
          </IconTooltip>
        )}
      </DialogContent>
    </>
  );
}

export const SheetHeader = (props: {
  title: ReactNode;
  description?: ReactNode;
  className?: string;
}) => (
  <div className={cn("flex flex-col gap-0.5 p-4", props.className)}>
    <DialogTitle className="font-heading text-base font-medium">{props.title}</DialogTitle>
    {props.description && (
      <DialogDescription className="text-muted-foreground">{props.description}</DialogDescription>
    )}
  </div>
);
