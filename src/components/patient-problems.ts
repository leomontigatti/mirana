import { commonRefusals } from "#/lib/refusal-text.ts";

/** What a patient's page and form say to each of the server's refusals. */
export const patientRefusals = {
  ...commonRefusals,
  forbidden: {
    text: "No tenés permiso para esto: lo hace un editor del paciente o un administrador.",
  },
  notFound: { text: "Ya no encontramos a este paciente." },
  invalidEditor: { field: "editorId", text: "Ya no está activo. Elegí otro." },
  documentTaken: { field: "documentNumber", text: "Otro paciente ya lo tiene." },
};
