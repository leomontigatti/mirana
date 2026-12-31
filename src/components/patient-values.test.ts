import { describe, expect, it } from "vite-plus/test";

import {
  editedPatient,
  patientProblems,
  patientValues,
  typedPatient,
} from "#/components/patient-values.ts";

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

  it("takes a foreign phone, saved before", () => {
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

describe("typedPatient", () => {
  const written = (typed: string) =>
    Object.fromEntries(Object.entries(typedPatient(typed)).filter(([, value]) => value !== ""));

  it("starts a new patient from the name typed looking for them", () => {
    expect(written(" Ana María Prueba ")).toEqual({ firstName: "Ana", lastName: "María Prueba" });
    expect(written("Ana")).toEqual({ firstName: "Ana" });
  });

  it("tells a phone from a DNI by its digits", () => {
    expect(written("351 555-1234")).toEqual({ phone: "3515551234" });
    expect(written("0351 15 555-1234")).toEqual({ phone: "3515551234" });
    expect(written("+54 9 351 555-1234")).toEqual({ phone: "3515551234" });
    expect(written("30.123.456")).toEqual({ documentType: "dni", documentNumber: "30123456" });
  });

  it("starts empty from a blank text, or one that mixes letters and digits", () => {
    expect(written("")).toEqual({});
    expect(written("AAA123")).toEqual({});
  });
});
