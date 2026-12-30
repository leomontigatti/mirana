import { describe, expect, it } from "vite-plus/test";

import { editedPatient, patientProblems, patientValues } from "#/components/patient-values.ts";

const ana = {
  ...patientValues(null),
  firstName: "Ana",
  lastName: "Prueba",
  phone: "3515551234",
  documentType: "dni",
  documentNumber: "30123456",
};

const problemsOf = (changed: Partial<typeof ana>) =>
  Object.fromEntries(patientProblems({ ...ana, ...changed }));

describe("patientProblems", () => {
  it("takes a patient with only what is required", () => {
    expect(problemsOf({ documentType: "", documentNumber: "" })).toEqual({});
  });

  it("names every wrong field at once, the document's too", () => {
    expect(
      problemsOf({ firstName: " ", lastName: "", phone: "351", documentNumber: "12" }),
    ).toEqual({
      firstName: "Este campo es obligatorio.",
      lastName: "Este campo es obligatorio.",
      phone: "Ingresá 10 números.",
      documentNumber: "Ingresá entre 6 y 9 números.",
    });
  });

  it("asks for the half of the document that is missing, under it", () => {
    expect(problemsOf({ documentType: "" })).toEqual({ documentType: "Elegí el tipo." });
    expect(problemsOf({ documentNumber: "" })).toEqual({ documentNumber: "Falta el número." });
  });

  it("keeps a foreign phone as it was saved", () => {
    expect(problemsOf({ phone: "+59899123456" })).toEqual({});
  });

  it("refuses a birth date that is no date, or has not come", () => {
    expect(problemsOf({ birthDate: "31/02/2020" })).toEqual({ birthDate: "Revisá la fecha." });
    expect(problemsOf({ birthDate: "2999-01-01" })).toEqual({ birthDate: "No puede ser futura." });
  });
});

describe("editedPatient", () => {
  it("saves what was changed over what someone else saved meanwhile", () => {
    const now = { ...ana, address: "Av. Colón 1234", phone: "3515550000" };
    expect(editedPatient(ana, { ...ana, firstName: "Anita" }, now)).toEqual({
      ...now,
      firstName: "Anita",
    });
  });

  it("saves the document whole: a type never goes with another's number", () => {
    const now = { ...ana, documentType: "passport", documentNumber: "AAA123456" };
    expect(editedPatient(ana, { ...ana, documentNumber: "30999888" }, now)).toEqual({
      ...ana,
      documentNumber: "30999888",
    });
  });
});
