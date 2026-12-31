import { Field } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { receptionNoteMaxLength } from "#/lib/appointments.ts";

/** What reception writes for itself on an appointment. */
export const ReceptionNote = (props: {
  value: string;
  problem: string | undefined;
  onChange: (value: string) => void;
}) => (
  <Field
    optional
    label="Nota de recepción"
    hint="La información clínica va en la historia clínica, no acá."
    problem={props.problem}
  >
    <Input
      autoComplete="off"
      placeholder="Trae radiografías"
      maxLength={receptionNoteMaxLength}
      value={props.value}
      onValueChange={props.onChange}
    />
  </Field>
);
