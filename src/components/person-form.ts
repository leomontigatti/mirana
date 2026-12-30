import type * as z from "zod";

import { schemaProblems } from "#/components/form-problems.ts";
import { isForeignPhone, phoneHint, phoneProblem } from "#/lib/argentine-phone.ts";
import { requiredText } from "#/lib/form-text.ts";
import { isOneOf } from "#/lib/is-one-of.ts";
import { documentSchema, documentTypeLabels, documentTypes } from "#/lib/patients.ts";
import type { DocumentType } from "#/lib/patients.ts";

// What the forms of a patient and of a guardian share: their phone and their document.

export const documentTypeOptions = [
  { value: "", label: "Sin documento" },
  ...documentTypes.map((type) => ({ value: type, label: documentTypeLabels[type] })),
];

const documentNumberExamples: Record<DocumentType, string> = {
  dni: "30123456",
  passport: "AAA123456",
  other: "A1234567",
};

/** A made-up number of the type picked, as its field's placeholder: none until one is. */
export const documentNumberPlaceholder = (type: string) =>
  isOneOf(documentTypes, type) ? documentNumberExamples[type] : undefined;

/** The select's value as the server takes it. */
export const documentTypeToSave = (type: string) => (isOneOf(documentTypes, type) ? type : null);

const texts = {
  // Refused with only spaces in them.
  firstName: requiredText,
  lastName: requiredText,
  name: requiredText,
  phone: "Revisá el teléfono.",
  birthDate: "Revisá la fecha.",
  futureBirthDate: "No puede ser futura.",
  birthDateTooOld: "No puede ser de hace más de 100 años.",
  documentIncomplete: "Falta el número.",
  invalidDni: "Ingresá entre 6 y 9 números.",
};

/** What a form holds of a person's phone and document, as text. */
interface PersonValues {
  phone: string;
  documentType: string;
  documentNumber: string;
}

/**
 * What `schema`, the server's own, refuses of `input`, and of the phone and the document `written`,
 * whose rules it only gets to once the rest is right.
 */
export function personProblems(schema: z.ZodType, input: unknown, written: PersonValues) {
  const problems = schemaProblems(schema, input, texts);
  const phone = written.phone === "" ? requiredText : phoneProblem(written.phone);
  if (phone) {
    problems.set("phone", phone);
  }
  problems.delete("documentNumber");
  const documentType = documentTypeToSave(written.documentType);
  if (documentType === null && written.documentNumber.trim() !== "") {
    problems.set("documentType", "Elegí el tipo.");
    return problems;
  }
  const document = { documentType, documentNumber: written.documentNumber };
  return new Map([...problems, ...schemaProblems(documentSchema, document, texts)]);
}

/** Under a person's phone: how to write it or, for one from another country, why it cannot change. */
export const phoneHintOf = (phone: string) =>
  isForeignPhone(phone) ? "Es de otro país y no se cambia acá." : phoneHint;
