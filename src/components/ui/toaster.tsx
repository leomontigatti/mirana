import {
  Toast,
  ToastAction,
  ToastClose,
  ToastDescription,
  ToastRegion,
  ToastTitle,
} from "@ui-sdk/react/toast";
import { cn } from "cn";
import { CircleAlertIcon, CircleCheckIcon, InfoIcon, TriangleAlertIcon, XIcon } from "lucide-react";

import { Button } from "#/components/ui/button.tsx";
import { toaster } from "#/components/ui/toast.ts";
import { tones } from "#/components/ui/tones.ts";

// Look: shadcn/ui's toast (MIT, LICENSE-shadcn-ui.txt), in an alert's colours.

const kinds = {
  error: { tone: tones.destructive, Icon: CircleAlertIcon },
  info: { tone: tones.info, Icon: InfoIcon },
  success: { tone: tones.success, Icon: CircleCheckIcon },
  warning: { tone: tones.warning, Icon: TriangleAlertIcon },
};

/** Behind the newest one, the rest show an edge; the pointer or the focus spreads them out. */
const stackClassName = [
  "absolute inset-x-0 bottom-0 z-[calc(100-var(--toast-index))] h-(--toast-height) overflow-hidden rounded-xl bg-popover text-sm shadow-lg outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/50",
  "[--y:calc(var(--toast-index)*-0.75rem)] translate-x-(--toast-swipe-x,0px) translate-y-[calc(var(--y)+var(--toast-swipe-y,0px))] scale-[calc(1-var(--toast-index)*0.05)]",
  "transition-[translate,scale,opacity,height] duration-300 motion-reduce:transition-opacity",
  "not-data-front:not-data-expanded:h-(--toast-front-height)",
  "data-expanded:[--y:calc(-1*(var(--toast-offset)+var(--toast-index)*0.75rem))] data-expanded:scale-100",
  "data-starting-style:opacity-0 data-starting-style:data-front:[--y:100%] data-ending-style:opacity-0 data-swiping:transition-none",
];

/** Shows every `toast`, over the page and any dialog. Once, at the app's root. */
export const Toaster = () => (
  <ToastRegion
    toaster={toaster}
    side="bottom"
    align="end"
    aria-label="Avisos"
    className="fixed right-4 bottom-4 z-50 h-(--toast-front-height) w-[calc(100%-2rem)] max-w-sm outline-none data-expanded:h-[calc(var(--toast-stack-height)+(var(--toast-count)-1)*0.75rem)]"
  >
    {({ type }) => {
      const { tone, Icon } = kinds[type as keyof typeof kinds];
      return (
        <Toast className={cn(stackClassName)}>
          <div
            className={cn(
              "flex h-full items-center gap-3 rounded-[inherit] border py-2 pr-2 pl-4",
              tone.surface,
            )}
          >
            <Icon aria-hidden className={cn("size-4 shrink-0", tone.icon)} />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <ToastTitle className="font-medium" />
              <ToastDescription className="text-current/80" />
            </div>
            <ToastAction render={<Button variant="outline" size="sm" />} />
            <ToastClose
              aria-label="Cerrar aviso"
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="text-current hover:bg-current/10 hover:text-current"
                />
              }
            >
              <XIcon aria-hidden />
            </ToastClose>
          </div>
        </Toast>
      );
    }}
  </ToastRegion>
);
