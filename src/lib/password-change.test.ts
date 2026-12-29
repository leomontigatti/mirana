import { describe, expect, it } from "vite-plus/test";

import { passwordChangeProblems } from "#/lib/password-change.ts";

const good = { current: "la-de-antes", next: "una-clave-larga", repeated: "una-clave-larga" };
const required = "Este campo es obligatorio.";

describe("passwordChangeProblems", () => {
  it.each([
    { name: "nothing wrong", values: good, problems: {} },
    {
      name: "every box empty",
      values: { current: "", next: "", repeated: "" },
      problems: { current: required, next: required, repeated: required },
    },
    {
      name: "the current password again",
      values: { ...good, current: good.next },
      problems: { next: "Es la misma que la actual." },
    },
    {
      name: "a repetition that differs",
      values: { ...good, repeated: "otra-clave-larga" },
      problems: { repeated: "Las contraseñas no coinciden." },
    },
    {
      name: "too few characters",
      values: { ...good, next: "a234567", repeated: "a234567" },
      problems: { next: "Es muy corta." },
    },
    {
      name: "too many bytes",
      values: { ...good, next: "a".repeat(73), repeated: "a".repeat(73) },
      problems: { next: "Es muy larga." },
    },
    {
      name: "a letter with an accent, whatever its length",
      values: { ...good, next: "ñ", repeated: "ñ" },
      problems: { next: "Tiene tildes, eñes, espacios o emojis." },
    },
  ])("says of $name", ({ values, problems }) => {
    expect(Object.fromEntries(passwordChangeProblems(values))).toEqual(problems);
  });
});
