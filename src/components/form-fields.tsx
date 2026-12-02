import { createFormHookContexts, useStore } from "@tanstack/react-form";
import type { AnyFormApi } from "@tanstack/react-form";

import { Badge } from "#/components/ui/badge.tsx";
import { FieldDescription, FieldLabel } from "#/components/ui/field.tsx";

// What the form kit's fields share: the contexts a field reads its value
// through, and the parts of its markup. Apart from `app-form.tsx`, so a field
// in a file of its own (`phone-field.tsx`) reads them without importing the kit
// that registers it.

export const { fieldContext, formContext, useFieldContext } = createFormHookContexts();

export const joinIds = (...ids: (string | undefined)[]) =>
  ids.filter(Boolean).join(" ") || undefined;

/** A field's label, with an `info` `Opcional` badge at its end when the form can go without it. */
export function FormFieldLabel(props: { htmlFor: string; optional?: boolean; children: string }) {
  const label = <FieldLabel htmlFor={props.htmlFor}>{props.children}</FieldLabel>;
  return props.optional ? (
    <div className="flex items-center justify-between gap-2">
      {label}
      <Badge variant="info">Opcional</Badge>
    </div>
  ) : (
    label
  );
}

/** The hint a field's input points at, when it has one. */
export function FieldHint(props: { id?: string; children?: string }) {
  return props.id ? <FieldDescription id={props.id}>{props.children}</FieldDescription> : null;
}

/** Whether the form is saving: a fieldset disables native inputs, not `Checkbox`. */
export const useSubmitting = (form: AnyFormApi) =>
  useStore(form.store, (state) => state.isSubmitting);

interface Option {
  value: string;
  label: string;
}

/** The picks in the options' order: the same picks always compare as the same value. */
export function pickedIn(options: Option[], picked: readonly string[]): string[] {
  return options.flatMap((option) => (picked.includes(option.value) ? [option.value] : []));
}
