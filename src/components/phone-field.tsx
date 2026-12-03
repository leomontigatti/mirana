import { requiredMessage } from "#/components/form-problems.ts";
import { useRef } from "react";
import type { ReactNode } from "react";

import { FieldHint, FormFieldLabel, joinIds, useFieldContext } from "#/components/form-fields.tsx";
import { placeAttributes } from "#/components/field-size.ts";
import type { FieldPlace } from "#/components/field-size.ts";
import { FieldProblemText, useFieldId, useFieldProblem } from "#/components/field-problem.tsx";
import { OptionSelect } from "#/components/option-select.tsx";
import { ButtonGroup } from "#/components/ui/button-group.tsx";
import { Field } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { keepPhoneCharacters } from "#/lib/phones.ts";
import type { PhoneCountry, PhoneEntry, PhoneEntryRefusal } from "#/lib/phones.ts";

// A person's phone: Argentina, `🇦🇷 +54`, and its 10 national digits, or
// `Otro` and the whole international number. The form holds a `PhoneEntry`;
// `phoneSchema` reads it into E.164 (`src/lib/phones.ts`).

/** What each refusal of a phone field's entry tells the user to type. */
export const phoneMessages: Record<PhoneEntryRefusal, string> = {
  missingPhone: requiredMessage,
  notDigits: "Escribí solo los números, sin espacios, guiones ni el código del país.",
  wrongArgentineNumber:
    "Ingresá 10 números: el código de área sin 0 y el número sin 15, por ejemplo 3515551234.",
  invalidPhone:
    "Escribí un + y el número con el código de país, de 8 a 15 números, por ejemplo +59899123456.",
  argentineAsOther:
    "Para un número de Argentina, elegí +54 y escribí sus 10 números, por ejemplo 3515551234.",
};

const countryLabels: Record<PhoneCountry, string> = { AR: "🇦🇷 +54", other: "Otro" };

const countryOptions = Object.entries(countryLabels).map(([value, label]) => ({ value, label }));

/** How a number reaches WhatsApp: this project's hint for `Otro`. */
const otherHint = "Con el código de país, como en WhatsApp: +59899123456.";

export function PhoneField(
  props: FieldPlace & {
    label: string;
    required?: boolean;
    hint?: string;
    /** Marks the label `Opcional`. */
    optional?: boolean;
    /** A button after the number, such as a patient's `Ver conversación`. */
    action?: ReactNode;
  },
) {
  const field = useFieldContext<PhoneEntry>();
  const numberInput = useRef<HTMLInputElement>(null);
  const entry = field.state.value;
  const { problem, errorId, invalid } = useFieldProblem(field.name);
  const id = useFieldId(field.name);
  const hintId = `${id}-hint`;
  const country: PhoneCountry = entry.country === "AR" ? "AR" : "other";
  const argentine = country === "AR";
  return (
    <Field {...placeAttributes(props, "quarter")} data-invalid={invalid}>
      <FormFieldLabel htmlFor={id} optional={props.optional}>
        {props.label}
      </FormFieldLabel>
      <ButtonGroup className="w-full">
        <OptionSelect
          id={`${id}-country`}
          fit
          options={countryOptions}
          value={country}
          onValueChange={(picked) =>
            field.handleChange({
              country: picked,
              number: keepPhoneCharacters(picked, entry.number),
            })
          }
          onPicked={() => numberInput.current?.focus()}
          aria-label={`País: ${countryLabels[country]}`}
        />
        <Input
          ref={numberInput}
          id={id}
          name={field.name}
          type="tel"
          inputMode={argentine ? "numeric" : "tel"}
          autoComplete={argentine ? "tel-national" : "tel"}
          required={props.required}
          placeholder={argentine ? "3515551234" : undefined}
          value={entry.number}
          onChange={(event) =>
            field.handleChange({
              ...entry,
              number: keepPhoneCharacters(entry.country, event.target.value),
            })
          }
          onBlur={field.handleBlur}
          aria-invalid={invalid}
          aria-describedby={joinIds(hintId, errorId)}
        />
        {props.action}
      </ButtonGroup>
      <FieldHint id={hintId}>
        {[props.hint, argentine ? "Código de área sin 0 y número sin 15." : otherHint]
          .filter(Boolean)
          .join(" ")}
      </FieldHint>
      <FieldProblemText id={errorId}>{problem}</FieldProblemText>
    </Field>
  );
}
