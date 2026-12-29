import {
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialog as AlertDialogRoot,
  AlertDialogTitle,
} from "@ui-sdk/react/alert-dialog";
import { cn } from "cn";
import { useState } from "react";
import type { ComponentProps, ReactNode } from "react";

import { Button } from "#/components/ui/button.tsx";
import { backdropClassName, centredClassName, footerClassName } from "#/components/ui/overlay.ts";

interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The question. */
  title: string;
  /** What is lost, or what happens. */
  description: string;
  /** The action's own name, never `Aceptar`. */
  confirmLabel: string;
  /** It stays open, with a spinner, until a promise returned here settles. A failure is the action's to tell, in a toast. */
  onConfirm: () => unknown;
  cancelLabel?: string;
  /** A second answer to the same question. */
  alternative?: { label: string; onSelect: () => unknown };
  /** `false` for an action that loses nothing. */
  destructive?: boolean;
  /** The action cannot be taken now. */
  disabled?: boolean;
  /** What the assistant tells a person before it presses the action (UI SDK's `data-agent-confirm`). */
  agentConfirm?: string;
  finalFocus?: ComponentProps<typeof AlertDialogContent>["finalFocus"];
  /** A choice the action needs, such as where to send it. */
  children?: ReactNode;
}

/**
 * Asks before what cannot be undone or would surprise. With an `alternative`, or with
 * `destructive: false`, no answer is red. Look: shadcn/ui's alert dialog (MIT,
 * LICENSE-shadcn-ui.txt).
 */
export function ConfirmDialog(props: ConfirmDialogProps) {
  const { alternative, destructive = true } = props;
  const [running, setRunning] = useState<"confirm" | "alternative" | null>(null);

  // Closed from here and not as a close part's `action`: what it does can take away the page
  // that asked, which UI SDK would take for a refusal to close.
  async function answer(which: "confirm" | "alternative", act: () => unknown) {
    setRunning(which);
    try {
      await act();
    } catch {
      // Told by the action itself.
    }
    setRunning(null);
    props.onOpenChange(false);
  }

  return (
    <AlertDialogRoot
      open={props.open}
      onOpenChange={(open, details) => {
        if (running === null) {
          props.onOpenChange(open);
        } else {
          details.cancel();
        }
      }}
    >
      <AlertDialogBackdrop className={backdropClassName} />
      <AlertDialogContent
        initialFocus="[data-cancel]"
        finalFocus={props.finalFocus}
        className={cn(
          centredClassName,
          "flex max-h-[calc(100dvh-2rem)] max-w-xs flex-col gap-4 overflow-y-auto overscroll-contain p-4",
          alternative ? "sm:max-w-md" : "sm:max-w-sm",
        )}
      >
        <div className="flex flex-col gap-1.5 max-sm:text-center">
          <AlertDialogTitle className="font-heading text-base font-medium">
            {props.title}
          </AlertDialogTitle>
          <AlertDialogDescription className="text-balance text-muted-foreground sm:text-pretty">
            {props.description}
          </AlertDialogDescription>
        </div>
        {/* What was picked stays as it was sent, while it is. */}
        <fieldset disabled={running !== null} className="contents">
          {props.children}
        </fieldset>
        <div className={cn(footerClassName, "-mx-4 -mb-4")}>
          <AlertDialogClose
            data-cancel=""
            render={
              <Button variant={alternative ? "ghost" : "outline"} disabled={running !== null} />
            }
          >
            {props.cancelLabel ?? "Cancelar"}
          </AlertDialogClose>
          {alternative && (
            <Button
              variant="outline"
              pending={running === "alternative"}
              disabled={running !== null}
              onClick={() => void answer("alternative", alternative.onSelect)}
            >
              {alternative.label}
            </Button>
          )}
          <Button
            variant={alternative || !destructive ? "default" : "destructive"}
            pending={running === "confirm"}
            disabled={props.disabled || running !== null}
            data-agent-confirm={props.agentConfirm}
            onClick={() => void answer("confirm", props.onConfirm)}
          >
            {props.confirmLabel}
          </Button>
        </div>
      </AlertDialogContent>
    </AlertDialogRoot>
  );
}
