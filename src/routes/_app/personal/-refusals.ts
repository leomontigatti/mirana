import { passwordCharactersText, passwordLengthText } from "#/lib/password-change.ts";
import { commonRefusals } from "#/lib/refusal-text.ts";

/** What the staff's forms and actions say to each refusal of the server. */
export const staffRefusals = {
  ...commonRefusals,
  forbidden: { text: "Solo un administrador puede cambiar el personal." },
  notFound: { text: "Ya no encontramos a esta persona." },
  lastAdmin: { field: "roles", text: "Tiene que quedar un administrador activo." },
  lastClinicalContact: {
    text: "Es el último contacto de derivación que lleva historias clínicas. Antes, elegí otro en la configuración de WhatsApp.",
  },
  ownPassword: { text: "La tuya la cambiás desde Cambiar contraseña." },
  emailTaken: { field: "email", text: "Ya hay una cuenta con ese correo." },
  passwordTooShort: { field: "password", text: passwordLengthText.short },
  passwordTooLong: { field: "password", text: passwordLengthText.long },
  passwordCharacters: { field: "password", text: passwordCharactersText },
  passwordRejected: { field: "password", text: "Es demasiado común." },
};

/** A staff screen's answer, but for the two refusals it has a page for. */
export function shownStaff<Shown extends { ok: boolean; reason?: string }>(answer: Shown) {
  if (!answer.ok && answer.reason !== "forbidden" && answer.reason !== "notFound") {
    throw new Error(`the staff was refused: ${answer.reason}`);
  }
  return answer;
}
