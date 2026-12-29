import type { ComponentProps } from "react";

import { Input } from "#/components/ui/input.tsx";
import { isForeignPhone, phoneDigits, phonePlaceholder } from "#/lib/argentine-phone.ts";

export type PhoneInputProps = Omit<
  ComponentProps<typeof Input>,
  "defaultValue" | "inputMode" | "onValueChange" | "type" | "value"
> & {
  /** Its ten digits, or a foreign number whole: `phoneFieldValue` reads it from the record. */
  value: string;
  onValueChange: (value: string) => void;
};

const digitsOf = (text: string) => text.replaceAll(/\D/g, "");

/** Sets the text past React's own setter, so React still sees an edit, and undoes one the form refuses. */
const writeText = (box: HTMLInputElement, text: string) =>
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(box, text);

/** An Argentine phone: takes digits alone, and cleans a whole number pasted in to its ten. */
export function PhoneInput({ value, onValueChange, readOnly, ...props }: PhoneInputProps) {
  return (
    <Input
      autoComplete="tel-national"
      placeholder={phonePlaceholder}
      {...props}
      type="tel"
      inputMode="numeric"
      value={value}
      onValueChange={(typed, { event }) => {
        const digits = phoneDigits(typed);
        if (
          digits !== typed &&
          digits === digitsOf(typed) &&
          event?.target instanceof HTMLInputElement
        ) {
          // Written here, so the caret stays where a character was dropped: React would leave it at the end.
          const box = event.target;
          const caret = digitsOf(typed.slice(0, box.selectionStart ?? typed.length)).length;
          writeText(box, digits);
          box.setSelectionRange(caret, caret);
        }
        onValueChange(digits);
      }}
      readOnly={readOnly || isForeignPhone(value)}
    />
  );
}
