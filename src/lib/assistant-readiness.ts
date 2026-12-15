import type { EventTemplateId } from "#/lib/whatsapp-templates.ts";

// What the assistant can do and what blocks the rest (docs/domain/assistant.md
// § What it can do): each requirement checked from the organization's data,
// never ticked by an admin. Nothing blocks connecting a number; a requirement
// not met warns or fails, and the assistant works meanwhile as its fallback says.

/** A requirement met (`ok`), met in part (`warn`), or not met (`fail`). */
export type ReadinessStatus = "ok" | "warn" | "fail";

/** The event templates the outbox sends; `solicitud_no_confirmada` has no sender yet. */
export const requiredEventTemplates = [
  "turno_movido",
  "turno_no_disponible",
  "reabrir_conversacion",
] as const satisfies readonly EventTemplateId[];

export interface AssistantReadiness {
  /** The organization's number is connected. */
  number: ReadinessStatus;
  /** The model has its key. */
  model: ReadinessStatus;
  /** `fail` while no active practitioner keeps clinical records; `warn` while no contact is picked. */
  handoff: ReadinessStatus;
  /**
   * The medical services patients can book by WhatsApp, of practising
   * practitioners with a schedule not ended, and those practitioners: `warn`
   * while one such medical service's practitioner has none, `fail` while none can be booked.
   */
  booking: { status: ReadinessStatus; services: number; practitioners: number };
  /** `fail` while an event template the outbox sends is not approved; `warn` while a picked one is not. */
  templates: ReadinessStatus;
}

/** Whether every requirement is met. */
export function readinessMet(readiness: AssistantReadiness) {
  return [
    readiness.number,
    readiness.model,
    readiness.handoff,
    readiness.booking.status,
    readiness.templates,
  ].every((status) => status === "ok");
}
