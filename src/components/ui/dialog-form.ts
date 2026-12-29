import { createContext, use, useEffect, useId, useState } from "react";

/** A form in a dialog, as the dialog sees it. */
export interface DialogFormState {
  isChanged: boolean;
  isSaving: boolean;
}

export const DialogFormContext = createContext<{
  report: (id: string, form: DialogFormState | null) => void;
  /** Asks before losing what the form with this id holds; `discard` runs on the answer. */
  ask: (id: string, discard: () => void) => void;
} | null>(null);

/**
 * Keeps what is written in a dialog's form from being lost: closing the dialog asks first once
 * `values` differ from the first ones, and nothing closes it while `isSaving`. `values` are plain
 * data. Returns what `Cancelar` calls with its own way out, which asks the same.
 */
export function useDialogForm(props: { values: unknown; isSaving: boolean }) {
  const dialog = use(DialogFormContext);
  if (!dialog) {
    throw new Error("useDialogForm goes in a component inside DialogContent");
  }
  const { report, ask } = dialog;
  const { isSaving } = props;
  const id = useId();
  const values = JSON.stringify(props.values);
  const [first] = useState(values);
  const isChanged = values !== first;

  useEffect(() => report(id, { isChanged, isSaving }), [report, id, isChanged, isSaving]);
  useEffect(() => () => report(id, null), [report, id]);

  return (leave: () => void) => {
    if (isSaving) {
      return;
    }
    if (isChanged) {
      ask(id, leave);
    } else {
      leave();
    }
  };
}
