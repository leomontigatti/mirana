import {
  DialogBackdrop,
  DialogClose,
  DialogDescription,
  DialogContent as DialogPart,
  Dialog as DialogRoot,
  DialogTitle,
} from "@ui-sdk/react/dialog";
import { useBlocker, useRouter } from "@tanstack/react-router";
import { cn } from "cn";
import { XIcon } from "lucide-react";
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";
import { flushSync } from "react-dom";

import { Button } from "#/components/ui/button.tsx";
import { DialogFormContext } from "#/components/ui/dialog-form.ts";
import type { DialogFormState } from "#/components/ui/dialog-form.ts";
import { IconTooltip } from "#/components/ui/icon-tooltip.tsx";
import { backdropClassName, centredClassName, footerClassName } from "#/components/ui/overlay.ts";
import { asksBeforeUnload } from "#/lib/leaving.ts";

// A form over the page it was opened from. Look: shadcn/ui's dialog (MIT, LICENSE-shadcn-ui.txt).

const QuestionContext = createContext<{
  /** Asked in place of the form; `discard` is what was asked for. */
  question: { discard: () => void } | null;
  keepEditing: () => void;
  isSaving: boolean;
} | null>(null);

/**
 * Closes by its ✕, Escape or a form's `Cancelar`, never by a click outside. With a form that
 * calls `useDialogForm`, it asks before losing what was written, also when what would lose it is
 * leaving the page, and stays while it saves.
 */
export function Dialog(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  const { onOpenChange } = props;
  const [forms, setForms] = useState<ReadonlyMap<string, DialogFormState>>(new Map());
  const [question, setQuestion] = useState<{ id: string; discard: () => void } | null>(null);
  const isSaving = [...forms.values()].some((form) => form.isSaving);
  const changed = [...forms].find(([, form]) => form.isChanged)?.[0];
  const router = useRouter({ warn: false });

  const report = useCallback((id: string, form: DialogFormState | null) => {
    setForms((last) => {
      const next = new Map(last);
      if (form) {
        next.set(id, form);
      } else {
        next.delete(id);
      }
      return next;
    });
    if (!form) {
      // Only once its form is gone: it would show again while the dialog fades.
      setQuestion((last) => (last?.id === id ? null : last));
    }
  }, []);
  const focused = useRef<Element | null>(null);
  const ask = useCallback((id: string, discard: () => void) => {
    // Read before the form hides, which takes the focus from it.
    focused.current = document.activeElement;
    setQuestion({ id, discard });
  }, []);
  const keepEditing = useCallback(() => {
    flushSync(() => setQuestion(null));
    if (focused.current instanceof HTMLElement) {
      focused.current.focus();
    }
  }, []);
  const formContext = useMemo(() => ({ report, ask }), [report, ask]);
  const questionContext = useMemo(
    () => ({ question, keepEditing, isSaving }),
    [question, keepEditing, isSaving],
  );

  return (
    <DialogFormContext value={formContext}>
      <QuestionContext value={questionContext}>
        <DialogRoot
          open={props.open}
          closeOnOutsidePress={false}
          onOpenChange={(open, details) => {
            if (open) {
              onOpenChange(true);
            } else if (isSaving) {
              details.cancel();
            } else if (question) {
              details.cancel();
              keepEditing();
            } else if (changed) {
              details.cancel();
              ask(changed, () => onOpenChange(false));
            } else {
              onOpenChange(false);
            }
          }}
        >
          {props.children}
        </DialogRoot>
        {/* A test may draw a dialog with no router around it. */}
        {router && props.open && (changed !== undefined || isSaving) && (
          <AskOnLeaving
            ask={(leave) => {
              // While it saves the page only stays: whether anything is lost is not known yet.
              if (changed !== undefined && !isSaving) {
                ask(changed, () => {
                  onOpenChange(false);
                  leave();
                });
              }
            }}
          />
        )}
      </QuestionContext>
    </DialogFormContext>
  );
}

/** An entry's place in the history, which the router keeps in its state. */
const placeOf = (state: unknown) =>
  typeof state === "object" &&
  state !== null &&
  "__TSR_index" in state &&
  typeof state.__TSR_index === "number"
    ? state.__TSR_index
    : 0;

/** The open dialogs that ask, the one on top last: only its question can be answered. */
const asking: ((leave: () => void) => void)[] = [];

/**
 * While it is there, leaving the page asks first: a link, the browser's back, or closing the tab. The
 * page stays at once, and `Descartar` leaves it again, so no navigation waits on an answer. While a
 * form saves, the page just stays.
 */
function AskOnLeaving({ ask }: { ask: (leave: () => void) => void }) {
  const { history, navigate } = useRouter();
  const latest = useRef(ask);
  const isHere = useRef(false);
  const [, draw] = useReducer((times: number) => times + 1, 0);
  const waiting = useRef<(() => void)[]>([]);
  const goOn = () => {
    for (const resolve of waiting.current.splice(0)) {
      resolve();
    }
  };
  useEffect(goOn);
  useEffect(() => {
    latest.current = ask;
  }, [ask]);
  useEffect(() => {
    const askLatest = (leave: () => void) => latest.current(leave);
    isHere.current = true;
    asking.push(askLatest);
    return () => {
      isHere.current = false;
      goOn();
      asking.splice(asking.indexOf(askLatest), 1);
    };
  }, []);
  useBlocker({
    enableBeforeUnload: asksBeforeUnload,
    shouldBlockFn: async ({ action, current, next }) => {
      if (!isHere.current) {
        return false;
      }
      // How far through the history a back or a forward went, read before it is undone.
      const steps = placeOf(window.history.state) - placeOf(history.location.state);
      if (action === "PUSH" || action === "REPLACE") {
        // A save closes the dialog and goes on to the record at once: let React close it first,
        // which it does by the time it has drawn this too.
        await new Promise<void>((resolve) => {
          waiting.current.push(resolve);
          draw();
        });
      }
      if (!isHere.current || current.pathname === next.pathname) {
        return false;
      }
      asking.at(-1)?.(() => {
        if (action === "PUSH" || action === "REPLACE") {
          void navigate({
            to: next.pathname as never,
            search: next.search as never,
            replace: action === "REPLACE",
            ignoreBlocker: true,
          });
        } else {
          history.go(steps, { ignoreBlocker: true });
        }
      });
      return true;
    },
  });
  return null;
}

/** On a phone: against the bottom of the screen, or of what the keyboard leaves of it. */
const phoneClassName =
  "max-sm:top-auto max-sm:bottom-[var(--keyboard-inset,0px)] max-sm:max-h-[calc(var(--visual-viewport-height,100dvh)-3rem)] max-sm:max-w-none max-sm:translate-y-0 max-sm:rounded-b-none max-sm:rounded-t-2xl max-sm:data-ending-style:translate-y-5 max-sm:data-ending-style:scale-100 max-sm:data-starting-style:translate-y-5 max-sm:data-starting-style:scale-100";

/** `wide` is for a form in two columns. A long one scrolls between its title and its buttons. */
export function DialogContent(props: { size?: "normal" | "wide"; children: ReactNode }) {
  const { size = "normal", children } = props;
  const context = use(QuestionContext);
  const isAsking = Boolean(context?.question);
  return (
    <>
      <DialogBackdrop className={backdropClassName} />
      <DialogPart
        className={cn(
          centredClassName,
          "flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden",
          size === "wide" ? "sm:max-w-2xl" : "sm:max-w-sm",
          phoneClassName,
        )}
      >
        <div className="min-h-0 scroll-pt-14 scroll-pb-20 overflow-y-auto overscroll-contain max-sm:scroll-pb-28">
          {/* The padding is in here: on what scrolls, it would hold the sticky ends off its edges. */}
          <div className="flex flex-col gap-4 p-4">
            {/* Hidden, not taken away: the form keeps what was written. */}
            <div className={isAsking ? "hidden" : "contents"}>{children}</div>
            {context?.question && (
              <DiscardQuestion discard={context.question.discard} onKeep={context.keepEditing} />
            )}
          </div>
        </div>
        {/* Hidden the same way, so the focus can go back to it. */}
        <IconTooltip
          label="Cerrar"
          render={
            <DialogClose
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Cerrar"
                  disabled={context?.isSaving}
                  className={cn("absolute top-2 right-2 z-20", isAsking && "hidden")}
                />
              }
            />
          }
        >
          <XIcon aria-hidden />
        </IconTooltip>
      </DialogPart>
    </>
  );
}

function DiscardQuestion(props: { discard: () => void; onKeep: () => void }) {
  const id = useId();
  const keep = useRef<HTMLButtonElement>(null);
  useEffect(() => keep.current?.focus(), []);
  return (
    <div
      role="group"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-description`}
      className="flex flex-col gap-4"
    >
      <div className="flex flex-col gap-2">
        <h2 id={`${id}-title`} className="font-heading text-base leading-none font-medium">
          ¿Descartar los cambios?
        </h2>
        <p id={`${id}-description`} className="text-muted-foreground">
          Lo que escribiste se pierde.
        </p>
      </div>
      <DialogFooter>
        <Button ref={keep} variant="outline" onClick={props.onKeep}>
          Seguir editando
        </Button>
        <Button variant="destructive" onClick={props.discard}>
          Descartar
        </Button>
      </DialogFooter>
    </div>
  );
}

/** In view while the rest scrolls. */
export const DialogHeader = (props: { title: ReactNode; description?: ReactNode }) => (
  <div className="sticky top-0 z-10 -mx-4 -mt-4 -mb-2 flex flex-col gap-2 bg-popover py-4 pr-12 pb-2 pl-4">
    <DialogTitle className="font-heading text-base leading-none font-medium">
      {props.title}
    </DialogTitle>
    {props.description && (
      <DialogDescription className="text-muted-foreground">{props.description}</DialogDescription>
    )}
  </div>
);

/** The buttons, in view while the rest scrolls; `aside` is what the record's own action is, on the left. */
export const DialogFooter = (props: { aside?: ReactNode; children: ReactNode }) => (
  <div className={cn(footerClassName, "sticky bottom-0 z-10 -mx-4 -mb-4")}>
    {props.aside && <div className="flex flex-col sm:mr-auto sm:flex-row">{props.aside}</div>}
    {props.children}
  </div>
);
