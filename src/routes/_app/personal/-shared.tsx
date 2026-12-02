import { RefusalMessage, useFormAction } from "#/components/admin-form.tsx";
import * as z from "zod";

import { hasPlainCharacters } from "#/lib/password-change.ts";
import { roleLabels } from "#/lib/staff.ts";

// The pieces the staff screens share: refusal copy and the role checkboxes.

/** What a starting password with a space, an accent, an `ñ` or an emoji is refused with. */
export const passwordCharactersMessage =
  "Usá solo letras sin tilde ni eñe, números y signos, sin espacios.";

/** A starting password as the form checks it before the server: given, and plain characters only. */
export const startingPasswordField = z.string().min(1).refine(hasPlainCharacters);

/** The copy for every refusal the staff server functions return. */
const refusalMessages = {
  unauthenticated: "Tu sesión terminó. Ingresá de nuevo.",
  forbidden: "Solo un administrador puede ver y cambiar el personal.",
  mustChangePassword: "Elegí una contraseña nueva para continuar.",
  invalidInput: "Revisá los datos ingresados.",
  notFound: "No encontramos a esa persona.",
  lastAdmin: "Tiene que quedar al menos un administrador activo.",
  ownPassword: "Tu propia contraseña la cambiás desde Cambiar contraseña.",
  lastClinicalContact:
    "Es el último contacto de derivación que lleva historias clínicas. Antes, elegí otro en la configuración de WhatsApp.",
  emailTaken: "Ya hay una cuenta con ese correo.",
  passwordTooShort: "La contraseña inicial debe tener entre 8 y 72 caracteres.",
  passwordTooLong: "La contraseña inicial debe tener entre 8 y 72 caracteres.",
  passwordCharacters: passwordCharactersMessage,
  passwordRejected: "Esa contraseña es demasiado común o débil. Elegí otra.",
};

export type RefusalReason = keyof typeof refusalMessages;

export function useAction() {
  return useFormAction(refusalMessages, {
    emailTaken: "email",
    passwordTooShort: "password",
    passwordTooLong: "password",
    passwordCharacters: "password",
    passwordRejected: "password",
  });
}

/**
 * For the edit form, whose refusals show under the field that caused them: the
 * last admin's under the roles, the last clinical contact's under the roles or,
 * as `lastClinicalContactSetting`, under the setting.
 */
export function useEditAction() {
  return useFormAction(
    { ...refusalMessages, lastClinicalContactSetting: refusalMessages.lastClinicalContact },
    {
      lastAdmin: "roles",
      lastClinicalContact: "roles",
      lastClinicalContactSetting: "keepsClinicalRecords",
    },
  );
}

export function RefusalAlert({ reason }: { reason: RefusalReason }) {
  return <RefusalMessage message={refusalMessages[reason]} />;
}

/** The roles a form's `CheckboxGroupField` offers. */
export const roleOptions = Object.entries(roleLabels).map(([value, label]) => ({ value, label }));
