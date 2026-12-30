import { commonRefusals } from "#/lib/refusal-text.ts";
import { appointmentCollisionLabel, collisionLabel } from "#/lib/schedules.ts";
import type { AppointmentCollision, Collision } from "#/organization/schedules.ts";

/** What a schedule's forms and actions say to each refusal of the server. */
export const scheduleRefusals = {
  ...commonRefusals,
  forbidden: { text: "Solo un administrador o el propio profesional pueden cambiar sus horarios." },
  notFound: { text: "Ya no encontramos este horario." },
  changed: { text: "Alguien lo cambió mientras tanto. Cerrá y volvé a abrirlo." },
  practitionerInactive: { text: "El profesional está archivado: no se le pueden cargar horarios." },
  roomInactive: { field: "roomId", text: "Está archivado. Elegí otro." },
  dateInPast: { field: "date", text: "Ya pasó. Elegí hoy o después." },
  alreadyStarted: { text: "El horario ya empezó, así que no se puede eliminar. Terminalo." },
  roomFull: { text: "El consultorio ya está completo en ese horario." },
  practitionerBusy: { text: "El profesional ya tiene otro horario a esa hora." },
};

type Refused = {
  ok: false;
  reason: keyof typeof scheduleRefusals;
  collision?: Collision;
  appointment?: AppointmentCollision;
};

/** A collision told as the schedule or the appointment it meets; `null` for any other refusal. */
export function collisionText({ reason, collision, appointment }: Refused): string | null {
  const met =
    (collision && collisionLabel(collision)) ??
    (appointment && appointmentCollisionLabel(appointment));
  return met ? `${scheduleRefusals[reason].text} ${met}` : null;
}
