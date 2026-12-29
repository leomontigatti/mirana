/** What every form says under a required field left empty (docs/agents/ui-forms.md). */
export const requiredText = "Este campo es obligatorio.";

/** What is wrong with a required text of up to `max` characters. */
export function textProblem(text: string, max: number) {
  const { length } = text.trim();
  if (length === 0) {
    return requiredText;
  }
  return length > max ? `Hasta ${max} caracteres.` : undefined;
}

/** Each field's problem under its name, for the fields that have one: what `SaveForm` takes. */
export const problemsOf = (found: Record<string, string | undefined>) =>
  new Map(Object.entries(found).flatMap(([name, problem]) => (problem ? [[name, problem]] : [])));
