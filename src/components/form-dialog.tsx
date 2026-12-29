import { useId, useRef, useState } from "react";
import type { FormEvent, ReactNode, RefObject } from "react";

import { ErrorAlert } from "#/components/admin-form.tsx";
import { FormGrid } from "#/components/app-form.tsx";
import { FieldIdPrefixContext, FormProblemsContext } from "#/components/field-problem.tsx";
import type { FieldProblem } from "#/components/form-problems.ts";
import { Button } from "#/components/shadcn/button.tsx";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "#/components/shadcn/dialog.tsx";
import { Spinner } from "#/components/shadcn/spinner.tsx";
import { cn } from "cn";
import { useFocusProblem } from "#/hooks/use-focus-problem.ts";

// The exception to a form on a page of its own (style guide, Form dialogs): a
// small record that lives in its parent's list, created and edited over it.

/** What `FormDialog` needs of `useAppForm`'s form. */
interface DialogForm {
  handleSubmit: () => Promise<void>;
  reset: () => void;
}

/** A question the dialog asks in place of its form, such as `useDeactivation`'s. */
export interface DialogQuestion {
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}

/** What `FormDialog` needs of `useFormAction`, or of `refusalAction`. */
interface DialogAction {
  pending: boolean;
  error: string | null;
  errorField: string;
  setError: (error: string | null) => void;
}

/** The action of a form that keeps its own last refusal, under the field it names. */
export function refusalAction(
  pending: boolean,
  refusal: FieldProblem | null | undefined,
  clear: () => void,
): DialogAction {
  const { message, field } = refusal ?? { message: null, field: "" };
  return {
    pending,
    error: message,
    errorField: field,
    setError: (error) => {
      if (error === null) {
        clear();
      }
    },
  };
}

/**
 * Whether the dialog is open and what its last submit refused before calling
 * the server; `showProblems` is the form's `onSubmit`'s, like a form page's.
 * Closed, the focus goes back to what opened it, or to `fallback` when the save
 * took that away, such as the row of a record it removed.
 */
export function useFormDialog(fallback?: RefObject<HTMLElement | null>) {
  // `mounted` outlasts `open` by the closing animation, so the focus goes back
  // to what opened it; `opening` keys a form that starts over on each one.
  const [shown, setShown] = useState({ open: false, mounted: false, opening: 0 });
  const opener = useRef<Element | null>(null);
  const [problems, setProblems] = useState<FieldProblem[]>([]);
  const [problemsShown, setProblemsShown] = useState(0);
  return {
    ...shown,
    problems,
    problemsShown,
    // Each opening starts without the last one's refusals, however that one closed.
    show() {
      opener.current = document.activeElement;
      setProblems([]);
      setShown(({ opening }) => ({ open: true, mounted: true, opening: opening + 1 }));
    },
    hide() {
      setProblems([]);
      setShown((last) => ({ ...last, open: false }));
    },
    /** Once its closing animation ends. */
    unmount: () => setShown((last) => (last.open ? last : { ...last, mounted: false })),
    showProblems(refused: FieldProblem[]) {
      setProblems(refused);
      setProblemsShown((shown) => shown + 1);
    },
    clearProblems: () => setProblems([]),
    /**
     * The dialog's `finalFocus`, only with a `fallback`: Base UI lets a function
     * take the focus even from a dialog opened over this one meanwhile.
     */
    finalFocus: fallback && (() => (stillThere(opener.current) ? true : fallback.current)),
  };
}

/** Whether what opened a dialog can take the focus back; Safari leaves a clicked button's on the page. */
function stillThere(opener: Element | null): boolean {
  return opener !== null && opener.isConnected && opener !== document.body;
}

export type FormDialogControl = ReturnType<typeof useFormDialog>;

/**
 * A create or an edit in a dialog over the list it belongs to: the fields in
 * one column, a refusal above them or under the field it names, `aside` (a
 * record's `Archivar`) on the footer's left, `Cancelar` and the submit on its
 * right. Closing it, by `Cancelar`, Escape or the close button, drops what it
 * holds; a click outside does not close it, and nothing does while it saves.
 */
export function FormDialog(props: {
  dialog: FormDialogControl;
  form: DialogForm;
  action: DialogAction;
  title: ReactNode;
  description: string;
  submitLabel: string;
  /** `Volver` where `Cancelar` would read as the action itself. */
  closeLabel?: string;
  aside?: ReactNode;
  /**
   * Asked in place of the form, never in a second dialog over it: `Cancelar`
   * (or Escape) goes back to the form as it was left.
   */
  question?: DialogQuestion | null;
  /** A step's submit, which moves on instead of sending the form; `true` when it did. */
  advance?: () => boolean;
  /** A wider dialog, its halves side by side, scrolling when taller than the screen. */
  wide?: boolean;
  /** Hidden while another dialog stands in its place, keeping what it holds. */
  covered?: boolean;
  children: ReactNode;
}) {
  const { dialog, form, action, question } = props;
  const content = useRef<HTMLFormElement>(null);
  const alert = useRef<HTMLDivElement>(null);
  const problems = dialogProblems(dialog, action);
  const general = problems.find((problem) => !problem.field);
  const { problemsShown } = dialog;
  const idPrefix = useId();

  useFocusProblem(content, alert, [problemsShown, action.error]);

  function close() {
    if (action.pending) {
      return;
    }
    if (question) {
      question.onCancel();
    } else {
      dialog.hide();
    }
  }

  // Emptied only once out of sight, so it does not empty as it fades.
  function closed() {
    form.reset();
    action.setError(null);
    dialog.unmount();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Closing: what it held is dropped, even if its submit is pressed as it fades.
    if (!dialog.open) {
      return;
    }
    dialog.clearProblems();
    action.setError(null);
    if (props.advance?.()) {
      return;
    }
    void form.handleSubmit();
  }

  return (
    <Dialog
      open={dialog.open && !props.covered}
      onOpenChange={(open) => !open && close()}
      onOpenChangeComplete={(open) => !open && !dialog.open && closed()}
      disablePointerDismissal
    >
      <DialogContent
        finalFocus={dialog.finalFocus}
        className={cn(props.wide && "max-h-dvh overflow-y-auto sm:max-w-2xl")}
      >
        {/* Closing, it drops what it held: nothing in it can be pressed as it fades. */}
        <div className="contents" inert={!dialog.open}>
          {question && <QuestionContent question={question} pending={action.pending} />}
          {/* Hidden, not unmounted, while a question is asked: what was typed stays. */}
          <form
            ref={content}
            method="post"
            noValidate
            onSubmit={submit}
            className={question ? "hidden" : "contents"}
          >
            <DialogHeader>
              <DialogTitle>
                <span className="flex flex-wrap items-center gap-2">{props.title}</span>
              </DialogTitle>
              <DialogDescription>{props.description}</DialogDescription>
            </DialogHeader>
            {general && (
              <div ref={alert} tabIndex={-1} className="outline-none">
                <ErrorAlert message={general.message} />
              </div>
            )}
            <FieldIdPrefixContext.Provider value={`${idPrefix}-`}>
              <FormProblemsContext.Provider value={problems}>
                <FormGrid disabled={action.pending} pairs={props.wide}>
                  {props.children}
                </FormGrid>
              </FormProblemsContext.Provider>
            </FieldIdPrefixContext.Provider>
            <FormFooter
              aside={props.aside}
              pending={action.pending}
              submitLabel={props.submitLabel}
              closeLabel={props.closeLabel}
              onCancel={close}
            />
          </form>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** What the last submit refused: the checks before the server, then the server's refusal. */
function dialogProblems(dialog: FormDialogControl, action: DialogAction): FieldProblem[] {
  if (!action.error) {
    return dialog.problems;
  }
  return [...dialog.problems, { field: action.errorField, message: action.error }];
}

/** The form's footer: `aside` on the left, `Cancelar` and the submit on the right. */
function FormFooter(props: {
  aside?: ReactNode;
  pending: boolean;
  submitLabel: string;
  closeLabel?: string;
  onCancel: () => void;
}) {
  return (
    <DialogFooter className="items-center">
      {props.aside && <div className="mr-auto">{props.aside}</div>}
      <Button type="button" variant="outline" disabled={props.pending} onClick={props.onCancel}>
        {props.closeLabel ?? "Cancelar"}
      </Button>
      <Button type="submit" disabled={props.pending}>
        {props.pending && <Spinner data-icon="inline-start" aria-hidden />}
        {props.submitLabel}
      </Button>
    </DialogFooter>
  );
}

/** The question in place of the form, with `Cancelar` back to it. */
function QuestionContent(props: { question: DialogQuestion; pending: boolean }) {
  const { question } = props;
  return (
    <>
      <DialogHeader>
        <DialogTitle>{question.title}</DialogTitle>
        <DialogDescription>{question.description}</DialogDescription>
      </DialogHeader>
      <DialogFooter>
        <Button variant="outline" disabled={props.pending} onClick={question.onCancel}>
          Cancelar
        </Button>
        <Button variant="destructive" disabled={props.pending} onClick={question.onConfirm}>
          {question.confirmLabel}
        </Button>
      </DialogFooter>
    </>
  );
}
