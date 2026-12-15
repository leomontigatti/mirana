import type { LinkProps } from "@tanstack/react-router";

import type { AssistantReadiness, ReadinessStatus } from "#/lib/assistant-readiness.ts";

// What "Estado del asistente" says of each requirement (#598): its title, what
// the assistant does meanwhile, and the pages that fix it, as `Ver prestaciones,
// personal y horarios.` after the description.

export type RequirementId = "number" | "model" | "handoff" | "booking" | "templates";

/** The requirements in the order they show. */
const requirementOrder: readonly RequirementId[] = [
  "number",
  "model",
  "handoff",
  "booking",
  "templates",
];

/** A page an item links to, by its name in `Ver …`. */
interface SeeLink {
  label: string;
  to: LinkProps["to"];
}

export interface RequirementCopy {
  id: RequirementId;
  status: ReadinessStatus;
  title: string;
  description: string;
  links: SeeLink[];
}

const see = {
  contacts: { label: "derivaciones", to: "/whatsapp/configuracion/contactos" },
  staff: { label: "personal", to: "/personal" },
  services: { label: "prestaciones", to: "/prestaciones" },
  schedules: { label: "horarios", to: "/horarios" },
  templates: { label: "plantillas", to: "/whatsapp/plantillas" },
} satisfies Record<string, SeeLink>;

const conjunction = new Intl.ListFormat("es", { type: "conjunction" });

function count(amount: number, one: string, many: string) {
  return `${amount} ${amount === 1 ? one : many}`;
}

type Copy = Omit<RequirementCopy, "id" | "status">;

function numberCopy(status: ReadinessStatus): Copy {
  return status === "ok"
    ? {
        title: "Número conectado",
        description: "El asistente responde a los pacientes desde este número.",
        links: [],
      }
    : {
        title: "Todavía no hay un número conectado",
        description: "El asistente no responde a nadie hasta que conectes uno.",
        links: [],
      };
}

function modelCopy(status: ReadinessStatus): Copy {
  return status === "ok"
    ? {
        title: "El asistente está disponible",
        description:
          "Lee los mensajes de los pacientes y les responde según las reglas de comunicación.",
        links: [],
      }
    : {
        title: "El asistente no está disponible",
        description:
          "Los mensajes de los pacientes quedan sin responder en Conversaciones, para que los lea recepción. Escribinos para resolverlo.",
        links: [],
      };
}

/** `contacts` are the picked handoff contacts' names, in the order the settings list them. */
function handoffCopy(status: ReadinessStatus, contacts: readonly string[]): Copy {
  if (status === "fail") {
    return {
      title: "Ningún profesional activo lleva historias clínicas",
      description: "Las consultas de salud de los pacientes van a los administradores.",
      links: [see.staff],
    };
  }
  if (status === "warn") {
    return {
      title: "Todavía no elegiste contactos de derivación",
      description:
        "Mientras no elijas, las derivaciones van a los administradores, y las clínicas a los profesionales que llevan historias clínicas.",
      links: [see.contacts],
    };
  }
  const receive = contacts.length === 1 ? "recibe" : "reciben";
  return {
    title: "Contactos de derivación elegidos",
    description: `${conjunction.format(contacts)} ${receive} las derivaciones que no son de un turno.`,
    links: [see.contacts],
  };
}

function bookingCopy(booking: AssistantReadiness["booking"]): Copy {
  if (booking.status === "fail") {
    return {
      title: "Los pacientes no pueden reservar por WhatsApp",
      description:
        "Ninguna prestación que se reserva por WhatsApp es de un profesional activo con horarios. Si un paciente pide un turno, el asistente lo deriva.",
      links: [see.services, see.staff, see.schedules],
    };
  }
  if (booking.status === "warn") {
    return {
      title: "Algunas prestaciones no se pueden reservar por WhatsApp",
      description:
        "Son de profesionales sin horarios. Si un paciente pide una, el asistente lo deriva.",
      links: [see.services, see.schedules],
    };
  }
  return {
    title: "Los pacientes pueden reservar por WhatsApp",
    description: `Pueden reservar ${count(booking.services, "prestación", "prestaciones")}, con ${count(booking.practitioners, "profesional", "profesionales")}.`,
    links: [see.services],
  };
}

function templatesCopy(status: ReadinessStatus): Copy {
  if (status === "fail") {
    return {
      title: "Faltan plantillas de aviso aprobadas",
      description:
        "Hasta que Meta apruebe cada una, no se envía el aviso que la usa: el de un turno movido, el de un turno cancelado o la respuesta escrita con la conversación cerrada.",
      links: [see.templates],
    };
  }
  if (status === "warn") {
    return {
      title: "Hay plantillas sin aprobar",
      description: "Hasta que Meta no apruebe las plantillas, no pueden enviarse.",
      links: [see.templates],
    };
  }
  return {
    title: "Plantillas aprobadas por Meta",
    description: "Los recordatorios y avisos de los turnos se envían.",
    links: [see.templates],
  };
}

/** Every requirement's copy, in `requirementOrder`. */
export function requirementsCopy(
  readiness: AssistantReadiness,
  contacts: readonly string[],
): RequirementCopy[] {
  const copies: Record<RequirementId, Copy> = {
    number: numberCopy(readiness.number),
    model: modelCopy(readiness.model),
    handoff: handoffCopy(readiness.handoff, contacts),
    booking: bookingCopy(readiness.booking),
    templates: templatesCopy(readiness.templates),
  };
  const statuses: Record<RequirementId, ReadinessStatus> = {
    ...readiness,
    booking: readiness.booking.status,
  };
  return requirementOrder.map((id) => ({ id, status: statuses[id], ...copies[id] }));
}

/** The line under the section's title: what the assistant can do, or how many points are left. */
export function summaryText(pending: number) {
  if (pending === 0) {
    return "El asistente puede responder, dar turnos y derivar.";
  }
  const points = pending === 1 ? "Falta resolver 1 punto" : `Faltan resolver ${pending} puntos`;
  return `${points} para que el asistente haga todo lo que puede. Mientras tanto funciona como dice ${pending === 1 ? "ese punto" : "cada uno"}.`;
}

/** The parts of `Ver a, b y c.`: each link with what goes before it. */
export function seeLinkParts(links: readonly SeeLink[]) {
  return links.map((link, index) => ({
    link,
    before: index === 0 ? " Ver " : index === links.length - 1 ? " y " : ", ",
  }));
}
