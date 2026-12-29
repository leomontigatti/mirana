import type * as z from "zod";

/** One refused field of a form, in the form's own copy. */
export interface FieldProblem {
  /** The form's field; empty for a problem about no field. */
  field: string;
  message: string;
}

type Issue = z.core.$ZodIssue;

/** What an empty required field says, whatever the field. */
export const requiredMessage = "Este campo es obligatorio.";

/** Whether the schema read the field as empty: parsed with `reportInput`, as every form's check is. */
function refusedEmpty(issue: Issue) {
  if (!("input" in issue)) {
    return false;
  }
  const input = issue.input;
  return (
    input === undefined ||
    input === null ||
    input === "" ||
    (Array.isArray(input) && input.length === 0)
  );
}

/** The copy for a field's problem from `messages`, by the schema's key. */
export function messageIn(messages: Record<string, string>) {
  return (issue: Issue) => messages[String(issue.path.at(-1))] ?? "Revisá los datos ingresados.";
}

/**
 * What a schema refused, one problem per field, in the schema's order: an
 * empty field says `requiredMessage`, any other comes from `messageOf`, never
 * from Zod. `names` gives a schema's key the name the form holds it under.
 */
export function fieldProblems(
  issues: readonly Issue[],
  messageOf: (issue: Issue) => string,
  names: Record<string, string> = {},
): FieldProblem[] {
  const problems = new Map<string, string>();
  for (const issue of issues) {
    const key = String(issue.path.at(-1) ?? "");
    const field = names[key] ?? key;
    if (!problems.has(field)) {
      problems.set(field, refusedEmpty(issue) ? requiredMessage : messageOf(issue));
    }
  }
  return [...problems].map(([field, message]) => ({ field, message }));
}

/**
 * What `schema`, the server's own, refuses of a form's `values`, each text under its field's name:
 * what `SaveForm` takes. `texts` words a field's refusals other than being empty or too long, by the
 * field's name, and a rule of the schema's own by its message.
 */
export function schemaProblems(
  schema: z.ZodType,
  values: unknown,
  texts: Record<string, string> = {},
) {
  const { error } = schema.safeParse(values, { reportInput: true });
  const problems = fieldProblems(error?.issues ?? [], (issue) =>
    issue.code === "too_big" && issue.origin === "string"
      ? `Hasta ${issue.maximum} caracteres.`
      : (texts[issue.message] ?? messageIn(texts)(issue)),
  );
  return new Map(problems.map(({ field, message }) => [field, message]));
}
