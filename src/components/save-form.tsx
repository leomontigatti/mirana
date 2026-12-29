import type { ReactNode } from "react";

import { Alert, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { DialogFooter } from "#/components/ui/dialog.tsx";
import { useFocusFirstProblem } from "#/hooks/use-focus-first-problem.ts";
import type { Problems } from "#/hooks/use-save.ts";

/** A form: what is wrong with it as a whole, its fields and its buttons. `useSave` submits it. */
export function SaveForm(props: {
  problems: Problems;
  /** The alert's title, for a form that does something other than save. */
  failedTitle?: string;
  isSaving: boolean;
  submitLabel: string;
  onSubmit: (form: FormData) => void;
  /** For a form in a dialog. */
  onCancel?: () => void;
  children: ReactNode;
}) {
  const { problems, failedTitle = "No se guardó" } = props;
  const form = useFocusFirstProblem(problems);
  const submit = (
    <Button type="submit" pending={props.isSaving}>
      {props.submitLabel}
    </Button>
  );
  return (
    <form
      ref={form}
      method="post"
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        props.onSubmit(new FormData(event.currentTarget));
      }}
    >
      {problems.has("form") && (
        <Alert variant="destructive">
          <AlertTitle>{failedTitle}</AlertTitle>
          <AlertDescription>{problems.get("form")}</AlertDescription>
        </Alert>
      )}
      {/* What is sent is what is written: nothing changes until it is saved. */}
      <div inert={props.isSaving} className="flex flex-col gap-4">
        {props.children}
      </div>
      {props.onCancel ? (
        <DialogFooter>
          <Button variant="outline" disabled={props.isSaving} onClick={props.onCancel}>
            Cancelar
          </Button>
          {submit}
        </DialogFooter>
      ) : (
        submit
      )}
    </form>
  );
}
