import { CircleAlertIcon } from "lucide-react";
import { createContext, useContext } from "react";

import type { FieldProblem } from "#/components/form-problems.ts";
import { FieldError } from "#/components/shadcn/field.tsx";

// What a form's fields show of what the last submit refused: each field finds
// its own problem by name, and says it under itself.

/** What the last submit refused, which each field finds its own in. */
export const FormProblemsContext = createContext<FieldProblem[]>([]);

/** A field's problem, and what its input needs to say so to a screen reader. */
export function useFieldProblem(name: string) {
  const problem = useContext(FormProblemsContext).find((one) => one.field === name)?.message;
  return problem
    ? { problem, errorId: `${name}-error`, invalid: true as const }
    : { problem, errorId: undefined, invalid: undefined };
}

/** Under the field, after an alert mark. No live region: focus moves to the first one, which reads it out. */
export function FieldProblemText(props: { id?: string; children?: string | null }) {
  return props.id ? (
    <FieldError id={props.id} role={undefined}>
      <div className="flex items-start gap-1.5">
        <CircleAlertIcon aria-hidden className="mt-0.75 size-3.5 shrink-0" />
        <span>{props.children}</span>
      </div>
    </FieldError>
  ) : null;
}
