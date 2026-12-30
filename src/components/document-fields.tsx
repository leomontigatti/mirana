import type { ReactNode } from "react";

import { documentNumberPlaceholder, documentTypeOptions } from "#/components/person-form.ts";
import { Field } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Select } from "#/components/ui/select.tsx";

/** A person's document: its type and its number, a row of their form's `FieldGrid`. */
export function DocumentFields(props: {
  type: string;
  number: string;
  onTypeChange: (type: string) => void;
  onNumberChange: (number: string) => void;
  typeProblem?: ReactNode;
  numberProblem?: ReactNode;
  /** Under the number: who else has it. */
  warning?: ReactNode;
}) {
  return (
    <>
      <Field optional label="Tipo de documento" size="half" startsRow problem={props.typeProblem}>
        <Select
          options={documentTypeOptions}
          value={props.type}
          onValueChange={props.onTypeChange}
        />
      </Field>
      <Field
        optional
        label="Número de documento"
        size="half"
        warning={props.warning}
        problem={props.numberProblem}
      >
        <Input
          autoComplete="off"
          placeholder={documentNumberPlaceholder(props.type)}
          value={props.number}
          onValueChange={props.onNumberChange}
        />
      </Field>
    </>
  );
}
