import * as z from "zod";

import { requiredText } from "#/lib/form-text.ts";

export const minPasswordLength = 8;
/** The sign-in provider refuses a longer password. Counted in UTF-8 bytes: "ñ" takes two, an emoji four. */
export const maxPasswordBytes = 72;

export function fitsMaxPasswordBytes(password: string) {
  return new TextEncoder().encode(password).length <= maxPasswordBytes;
}

/** Only what a keyboard types without accents: no space, accented letter, `ñ` or emoji. */
export function hasPlainCharacters(password: string) {
  return /^[\x21-\x7E]*$/.test(password);
}

export const passwordHint = "Entre 8 y 72 caracteres, sin tildes, eñes ni espacios.";

/** What to say of a password that is no good for its length. */
export const passwordLengthText = { short: "Es muy corta.", long: "Es muy larga." };
export const passwordCharactersText = "Tiene tildes, eñes, espacios o emojis.";

const newPasswordSchema = z
  .string()
  .refine(hasPlainCharacters, passwordCharactersText)
  .min(minPasswordLength, passwordLengthText.short)
  .refine(fitsMaxPasswordBytes, passwordLengthText.long);

export const samePasswordText = "Es la misma que la actual.";

interface PasswordChange {
  current: string;
  next: string;
  repeated: string;
}

/** What is wrong with a password being chosen, as far as it can be told before the server. */
export const newPasswordProblem = (password: string) =>
  password === "" ? requiredText : newPasswordSchema.safeParse(password).error?.issues[0]?.message;

const nextProblem = ({ current, next }: PasswordChange) =>
  newPasswordProblem(next) ?? (next === current ? samePasswordText : undefined);

function repeatedProblem({ next, repeated }: PasswordChange) {
  if (repeated === "") {
    return requiredText;
  }
  return repeated === next ? undefined : "Las contraseñas no coinciden.";
}

/** What is wrong with each box, by its name, as far as it can be told before the server. */
export function passwordChangeProblems(values: PasswordChange): Map<string, string> {
  const found = {
    current: values.current === "" ? requiredText : undefined,
    next: nextProblem(values),
    repeated: repeatedProblem(values),
  };
  return new Map(
    Object.entries(found).flatMap(([name, problem]) => (problem ? [[name, problem]] : [])),
  );
}

export const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: newPasswordSchema,
});
