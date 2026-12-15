import { Link } from "@tanstack/react-router";
import { useState } from "react";
import type { ReactNode } from "react";

import { FlatSection, RecordSection } from "#/components/record-section.tsx";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "#/components/ui/accordion.tsx";

import {
  NewBadge,
  order,
  statusIcons,
} from "#/routes/_app/whatsapp/configuracion/-checklist-prototype.tsx";
import type {
  Fix,
  RequirementId,
  Status,
  Stubs,
} from "#/routes/_app/whatsapp/configuracion/-checklist-prototype.tsx";

// PROTOTYPE (#598), never merged: variant D, A as an accordion. Each item says
// what happens and links where to fix it; the number's details sit in its item.

/** The page's own cards a requirement is fixed on, shown inside its item in D. */
export interface PageCards {
  number: ReactNode;
}

/** Where an item's `Ver …` links go, styled as shadcn's `ItemDescription` styles its links. */
const review = {
  contacts: { label: "derivaciones", to: "/whatsapp/configuracion/contactos" },
  staff: { label: "personal", to: "/personal" },
  services: { label: "prestaciones", to: "/prestaciones" },
  schedules: { label: "horarios", to: "/horarios" },
  templates: { label: "plantillas", to: "/whatsapp/plantillas" },
} satisfies Record<string, Fix>;

export interface DItem {
  title: string;
  description: string;
  links: Fix[];
}

/** D's own copy: every item says something, and its links follow what it says. */
const dCopy: Record<RequirementId, Partial<Record<Status, DItem>>> = {
  number: {
    ok: {
      title: "Número conectado",
      description: "El asistente responde a los pacientes desde este número.",
      links: [],
    },
    fail: {
      title: "Todavía no hay un número conectado",
      description: "El asistente no responde a nadie hasta que conectes uno.",
      links: [],
    },
  },
  model: {
    ok: {
      title: "El asistente está disponible",
      description:
        "Lee los mensajes de los pacientes y les responde según las reglas de comunicación.",
      links: [],
    },
    fail: {
      title: "El asistente no está disponible",
      description:
        "Los mensajes de los pacientes quedan sin responder en Conversaciones, para que los lea recepción. Escribinos para resolverlo.",
      links: [],
    },
  },
  handoff: {
    ok: {
      title: "Contactos de derivación elegidos",
      description:
        "Ana Pérez, que lleva historias clínicas, y Juan Gómez reciben las derivaciones que no son de un turno.",
      links: [review.contacts],
    },
    warn: {
      title: "Todavía no elegiste contactos de derivación",
      description:
        "Mientras no elijas, las derivaciones van a los administradores, y las clínicas a los profesionales que llevan historias clínicas.",
      links: [review.contacts],
    },
    fail: {
      title: "Ningún profesional activo lleva historias clínicas",
      description: "Las consultas de salud de los pacientes van a los administradores.",
      links: [review.staff],
    },
  },
  booking: {
    ok: {
      title: "Los pacientes pueden reservar por WhatsApp",
      description: "Pueden reservar 4 prestaciones, con 3 profesionales.",
      links: [review.services],
    },
    warn: {
      title: "Algunas prestaciones no se pueden reservar por WhatsApp",
      description:
        "Les falta un profesional activo que las ofrezca, o que tenga horarios. Si un paciente pide una, el asistente lo deriva.",
      links: [review.services, review.schedules],
    },
    fail: {
      title: "Los pacientes no pueden reservar por WhatsApp",
      description:
        "Ninguna prestación que se reserva por WhatsApp tiene un profesional activo con horarios. Si un paciente pide un turno, el asistente lo deriva.",
      links: [review.services, review.staff, review.schedules],
    },
  },
  templates: {
    ok: {
      title: "Plantillas aprobadas por Meta",
      description: "Los recordatorios y avisos de los turnos se envían.",
      links: [review.templates],
    },
    warn: {
      title: "Hay plantillas sin aprobar",
      description: "Hasta que Meta no apruebe las plantillas, no pueden enviarse.",
      links: [review.templates],
    },
    fail: {
      title: "Faltan plantillas de aviso aprobadas",
      description:
        "Hasta que Meta no las apruebe, el paciente no se entera cuando la organización mueve o cancela su turno, y una respuesta escrita con la conversación cerrada no le llega.",
      links: [review.templates],
    },
  },
};

export function dItem(stubs: Stubs, id: RequirementId): DItem & { status: Status } {
  const status = stubs[id];
  const entry = dCopy[id][status] ?? dCopy[id].ok;
  if (!entry) {
    throw new Error(`No copy for ${id}`);
  }
  return { ...entry, status };
}

/** D: A as an accordion; an item not met starts open, each says what happens and links where to fix it. */
export function VariantD({ stubs, cards }: { stubs: Stubs; cards: PageCards }) {
  const pending = order.filter((id) => stubs[id] !== "ok");
  const [open, setOpen] = useState<RequirementId[]>(pending);
  return (
    <RecordSection title="Estado del asistente" action={<NewBadge />}>
      <div className="flex flex-col gap-2">
        <p className="text-muted-foreground text-sm">
          {pending.length === 0 && "El asistente puede responder, dar turnos y derivar."}
          {pending.length === 1 &&
            "Falta resolver 1 punto para que el asistente haga todo lo que puede. Mientras tanto funciona como dice."}
          {pending.length > 1 &&
            `Faltan resolver ${pending.length} puntos para que el asistente haga todo lo que puede. Mientras tanto funciona como dice cada uno.`}
        </p>
        <Accordion multiple value={open} onValueChange={(value: RequirementId[]) => setOpen(value)}>
          {order.map((id) => {
            const item = dItem(stubs, id);
            return (
              <AccordionItem key={id} value={id}>
                <AccordionTrigger>
                  <span className="flex items-start gap-2.5">
                    <span className="mt-0.5">{statusIcons[item.status]}</span>
                    {item.title}
                  </span>
                </AccordionTrigger>
                <AccordionContent>
                  <div className="flex flex-col pl-6.5">
                    <p className="text-muted-foreground">
                      {item.description}
                      {item.links.length > 0 && " Ver "}
                      {item.links.map((link, index) => (
                        <span key={link.label}>
                          {index > 0 && (index === item.links.length - 1 ? " y " : ", ")}
                          <Link
                            to={link.to}
                            className="hover:text-primary underline underline-offset-4"
                          >
                            {link.label}
                          </Link>
                        </span>
                      ))}
                      {item.links.length > 0 && "."}
                    </p>
                    {id === "number" && <FlatSection value>{cards.number}</FlatSection>}
                  </div>
                </AccordionContent>
              </AccordionItem>
            );
          })}
        </Accordion>
      </div>
    </RecordSection>
  );
}
