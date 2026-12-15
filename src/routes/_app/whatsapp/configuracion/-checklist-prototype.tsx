import { Link } from "@tanstack/react-router";
import type { LinkProps } from "@tanstack/react-router";
import { ChevronDownIcon, CircleAlertIcon, CircleCheckIcon, TriangleAlertIcon } from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";

import { AlertStack } from "#/components/alert-stack.tsx";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "#/components/ui/accordion.tsx";
import { FlatSection, RecordSection } from "#/components/record-section.tsx";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Badge } from "#/components/ui/badge.tsx";
import { Button } from "#/components/ui/button.tsx";
import { ButtonGroup } from "#/components/ui/button-group.tsx";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "#/components/ui/collapsible.tsx";

// PROTOTYPE (#598), never merged: four variants of what the assistant can do
// and what blocks the rest, on WhatsApp `Configuración`, switchable via
// `?variant=` (A, B, C, D; D is A as an accordion, holding the page's own
// cards that fix a requirement). Each requirement's state is forced from the stub panel
// under them; nothing reads the organization's data.

export const variants = [
  { key: "A", name: "Lista de requisitos" },
  { key: "B", name: "Lo que puede y lo que no" },
  { key: "C", name: "Avisos arriba" },
  { key: "D", name: "A en acordeón" },
] as const;
export type VariantKey = (typeof variants)[number]["key"];

type Status = "ok" | "warn" | "fail";
type RequirementId = "number" | "model" | "handoff" | "booking" | "templates";
export type Stubs = Record<RequirementId, Status>;

export const allPassing: Stubs = {
  number: "ok",
  model: "ok",
  handoff: "ok",
  booking: "ok",
  templates: "ok",
};

/** What the 2026-12-14 test on `rubens` found (#295). */
export const rubensStubs: Stubs = {
  number: "ok",
  model: "ok",
  handoff: "warn",
  booking: "fail",
  templates: "warn",
};

const statesOf: Record<RequirementId, readonly Status[]> = {
  number: ["ok", "fail"],
  model: ["ok", "fail"],
  handoff: ["ok", "warn", "fail"],
  booking: ["ok", "warn", "fail"],
  templates: ["ok", "warn", "fail"],
};

const stubLabels: Record<RequirementId, string> = {
  number: "Número",
  model: "Asistente (clave del modelo)",
  handoff: "Contactos de derivación",
  booking: "Reservas por WhatsApp",
  templates: "Plantillas",
};

const statusLabels: Record<Status, string> = { ok: "Cumple", warn: "Aviso", fail: "Falta" };

interface Fix {
  label: string;
  to: LinkProps["to"];
}

interface Shown {
  title: string;
  /** What happens meanwhile: the fallback. */
  description?: string;
  /** Specific items, such as the medical services that cannot be booked. */
  details?: string[];
  fixes: Fix[];
}

const fixes = {
  number: { label: "Conectar número", to: "/whatsapp/configuracion" },
  contacts: { label: "Contactos de derivación", to: "/whatsapp/configuracion/contactos" },
  staff: { label: "Personal", to: "/personal" },
  services: { label: "Prestaciones", to: "/prestaciones" },
  schedules: { label: "Horarios", to: "/horarios" },
  templates: { label: "Plantillas", to: "/whatsapp/plantillas" },
} satisfies Record<string, Fix>;

/** Each requirement in each state: the requirement's title, its fallback, and what fixes it. */
const copy: Record<RequirementId, Partial<Record<Status, Shown>>> = {
  number: {
    ok: { title: "Número conectado", description: "+54 9 351 555-1234", fixes: [] },
    fail: {
      title: "Todavía no hay un número conectado",
      description: "El asistente no responde a nadie hasta que conectes uno.",
      fixes: [fixes.number],
    },
  },
  model: {
    ok: { title: "El asistente está disponible", fixes: [] },
    fail: {
      title: "El asistente no está disponible",
      description:
        "Los mensajes de los pacientes quedan sin responder en Conversaciones, para que los lea recepción. Escribinos para resolverlo.",
      fixes: [],
    },
  },
  handoff: {
    ok: {
      title: "Contactos de derivación elegidos",
      description: "Ana Pérez (lleva historias clínicas), Juan Gómez.",
      fixes: [],
    },
    warn: {
      title: "Todavía no elegiste contactos de derivación",
      description:
        "Mientras tanto, las derivaciones van a los administradores, y las consultas de salud a los profesionales que llevan historias clínicas.",
      fixes: [fixes.contacts],
    },
    fail: {
      title: "Ningún profesional activo lleva historias clínicas",
      description: "Las consultas de salud de los pacientes van a los administradores.",
      fixes: [fixes.staff],
    },
  },
  booking: {
    ok: {
      title: "Los pacientes pueden reservar por WhatsApp",
      description: "4 prestaciones, con 3 profesionales.",
      fixes: [],
    },
    warn: {
      title: "Algunas prestaciones no se pueden reservar por WhatsApp",
      description: "Si un paciente pide una de estas, el asistente lo deriva.",
      details: [
        "Ortodoncia: ningún profesional activo la ofrece.",
        "Limpieza: Ana Pérez no tiene horarios vigentes.",
      ],
      fixes: [fixes.services, fixes.schedules],
    },
    fail: {
      title: "Los pacientes no pueden reservar por WhatsApp",
      description:
        "Ninguna prestación que se reserva por WhatsApp tiene un profesional activo con horarios. Si un paciente pide un turno, el asistente lo deriva.",
      fixes: [fixes.services, fixes.staff, fixes.schedules],
    },
  },
  templates: {
    ok: { title: "Plantillas aprobadas por Meta", fixes: [] },
    warn: {
      title: "Una prestación usa una plantilla sin aprobar",
      description: "Hasta que Meta la apruebe, no se envía.",
      details: ["Recordatorio un día antes: Limpieza, Consulta."],
      fixes: [fixes.templates],
    },
    fail: {
      title: "Faltan plantillas de aviso aprobadas por Meta",
      description: "Hasta que Meta las apruebe:",
      details: [
        "Una respuesta escrita con la conversación cerrada no le llega al paciente.",
        "El paciente no se entera cuando la organización mueve o cancela su turno.",
      ],
      fixes: [fixes.templates],
    },
  },
};

const order: RequirementId[] = ["number", "model", "handoff", "booking", "templates"];

function shown(stubs: Stubs, id: RequirementId): Shown & { status: Status } {
  const status = stubs[id];
  const entry = copy[id][status] ?? copy[id].ok;
  if (!entry) {
    throw new Error(`No copy for ${id}`);
  }
  return { ...entry, status };
}

function FixLinks({ items }: { items: Fix[] }) {
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((fix) => (
        <Button
          key={fix.label}
          variant="outline"
          size="sm"
          nativeButton={false}
          render={<Link to={fix.to} />}
        >
          {fix.label}
        </Button>
      ))}
    </div>
  );
}

const statusIcons = {
  ok: <CircleCheckIcon className="text-success size-4 shrink-0" aria-label="Cumple" />,
  warn: <TriangleAlertIcon className="text-warning size-4 shrink-0" aria-label="Aviso" />,
  fail: <CircleAlertIcon className="text-destructive size-4 shrink-0" aria-label="Falta" />,
};

function NewBadge() {
  return <Badge variant="outline">nuevo</Badge>;
}

/** A: every requirement as a row, its state's icon, its fallback and its fixes. */
function RequirementRows({ stubs }: { stubs: Stubs }) {
  return (
    <ul className="divide-border flex flex-col divide-y">
      {order.map((id) => {
        const item = shown(stubs, id);
        return (
          <li key={id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row">
            <div className="flex flex-1 gap-2.5">
              <span className="mt-0.5">{statusIcons[item.status]}</span>
              <div className="flex flex-col gap-1">
                <span className="text-sm font-medium">{item.title}</span>
                {item.description && (
                  <span className="text-muted-foreground text-sm">{item.description}</span>
                )}
                {item.details && (
                  <ul className="text-muted-foreground list-disc pl-5 text-sm">
                    {item.details.map((detail) => (
                      <li key={detail}>{detail}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
            {item.status !== "ok" && <FixLinks items={item.fixes} />}
          </li>
        );
      })}
    </ul>
  );
}

function VariantA({ stubs }: { stubs: Stubs }) {
  const pending = order.filter((id) => stubs[id] !== "ok").length;
  return (
    <RecordSection title="Estado del asistente" action={<NewBadge />}>
      {pending ? (
        <div className="flex flex-col gap-4">
          <p className="text-muted-foreground text-sm">
            {pending === 1 ? "Falta resolver 1 punto" : `Faltan resolver ${pending} puntos`} para
            que el asistente haga todo lo que puede. Mientras tanto funciona como dice cada uno.
          </p>
          <RequirementRows stubs={stubs} />
        </div>
      ) : (
        <Collapsible>
          <div className="flex items-center gap-2.5">
            {statusIcons.ok}
            <span className="flex-1 text-sm">
              El asistente puede responder, dar turnos y derivar.
            </span>
            <CollapsibleTrigger
              render={
                <Button variant="ghost" size="sm">
                  Ver detalle
                  <ChevronDownIcon aria-hidden />
                </Button>
              }
            />
          </div>
          <CollapsibleContent className="mt-4">
            <RequirementRows stubs={stubs} />
          </CollapsibleContent>
        </Collapsible>
      )}
    </RecordSection>
  );
}

/** B: grouped by what the assistant does for patients, not by setting. */
interface Capability {
  label: string;
  needs: RequirementId[];
}

const capabilities: Capability[] = [
  { label: "Responder a los pacientes", needs: ["number", "model"] },
  { label: "Dar turnos", needs: ["booking"] },
  { label: "Derivar a una persona", needs: ["handoff"] },
  { label: "Avisar a los pacientes con plantillas", needs: ["templates"] },
];

function worst(stubs: Stubs, needs: RequirementId[]): Status {
  const states = needs.map((id) => stubs[id]);
  if (states.includes("fail")) {
    return "fail";
  }
  return states.includes("warn") ? "warn" : "ok";
}

function VariantB({ stubs }: { stubs: Stubs }) {
  // With no number or no model, nothing else matters to a patient yet.
  const answers = worst(stubs, ["number", "model"]) === "ok";
  const can = capabilities.filter((one) => answers && worst(stubs, one.needs) === "ok");
  const cannot = capabilities.filter((one) => !can.includes(one));
  return (
    <RecordSection title="Qué puede hacer el asistente" action={<NewBadge />}>
      <div className="grid gap-6 md:grid-cols-2">
        <section className="flex flex-col gap-3">
          <h3 className="text-sm font-medium">Puede</h3>
          {can.length ? (
            <ul className="flex flex-col gap-2">
              {can.map((one) => (
                <li key={one.label} className="flex items-center gap-2.5 text-sm">
                  {statusIcons.ok}
                  {one.label}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground text-sm">Todavía nada.</p>
          )}
        </section>
        <section className="flex flex-col gap-3">
          <h3 className="text-sm font-medium">No puede, o lo hace a medias</h3>
          {cannot.length ? (
            <ul className="flex flex-col gap-4">
              {cannot.map((one) => {
                const blocking = one.needs
                  .filter((id) => stubs[id] !== "ok")
                  .map((id) => shown(stubs, id));
                const status = blocking.length ? worst(stubs, one.needs) : "fail";
                return (
                  <li key={one.label} className="flex gap-2.5">
                    <span className="mt-0.5">{statusIcons[status]}</span>
                    <div className="flex flex-col gap-1.5">
                      <span className="text-sm font-medium">{one.label}</span>
                      {blocking.length ? (
                        blocking.map((item) => (
                          <div key={item.title} className="flex flex-col gap-1.5">
                            <span className="text-muted-foreground text-sm">
                              {item.title}. {item.description}
                            </span>
                            {item.details && (
                              <ul className="text-muted-foreground list-disc pl-5 text-sm">
                                {item.details.map((detail) => (
                                  <li key={detail}>{detail}</li>
                                ))}
                              </ul>
                            )}
                            <FixLinks items={item.fixes} />
                          </div>
                        ))
                      ) : (
                        <span className="text-muted-foreground text-sm">
                          Hasta que el asistente pueda responder.
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-muted-foreground text-sm">Nada: está todo listo.</p>
          )}
        </section>
      </div>
    </RecordSection>
  );
}

/** C: no section of its own; an alert per requirement not met, above the page's sections. */
function VariantC({ stubs }: { stubs: Stubs }) {
  const pending = order.flatMap((id) => (stubs[id] === "ok" ? [] : [shown(stubs, id)]));
  if (!pending.length) {
    return null;
  }
  return (
    <AlertStack>
      {pending.map((item) => (
        <Alert key={item.title} variant={item.status === "fail" ? "destructive" : "warning"}>
          <AlertTitle>{item.title}</AlertTitle>
          <AlertDescription>
            {item.description}
            {item.details && ` ${item.details.join(" ")}`}
          </AlertDescription>
          {item.fixes.length > 0 && (
            <AlertAction>
              {item.fixes.map((fix) => (
                <Button
                  key={fix.label}
                  variant="link"
                  nativeButton={false}
                  render={<Link to={fix.to} />}
                >
                  {fix.label}
                </Button>
              ))}
            </AlertAction>
          )}
        </Alert>
      ))}
    </AlertStack>
  );
}

/** The page's own cards a requirement is fixed on, shown inside its item in D. */
export interface PageCards {
  number: ReactNode;
  contacts: ReactNode;
}

/** The card a requirement in `status` is fixed on, when it is on this page. */
function cardFor(id: RequirementId, status: Status, cards: PageCards) {
  if (id === "number") {
    return cards.number;
  }
  // No practitioner keeps clinical records: that is fixed on `Personal`, not here.
  if (id === "handoff" && status !== "fail") {
    return cards.contacts;
  }
  return null;
}

/** D: A as an accordion; an item not met starts open, and the page's own card sits in its item. */
function VariantD({ stubs, cards }: { stubs: Stubs; cards: PageCards }) {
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
            const item = shown(stubs, id);
            const card = cardFor(id, item.status, cards);
            return (
              <AccordionItem key={id} value={id}>
                <AccordionTrigger>
                  <span className="flex items-start gap-2.5">
                    <span className="mt-0.5">{statusIcons[item.status]}</span>
                    {item.title}
                  </span>
                </AccordionTrigger>
                <AccordionContent>
                  <div className="flex flex-col gap-3 pr-1 pl-6.5">
                    {/* An item that holds its card lets the card say it. */}
                    {item.description && !card && (
                      <span className="text-muted-foreground">{item.description}</span>
                    )}
                    {item.details && (
                      <ul className="text-muted-foreground list-disc pl-5">
                        {item.details.map((detail) => (
                          <li key={detail}>{detail}</li>
                        ))}
                      </ul>
                    )}
                    {card ? <FlatSection value>{card}</FlatSection> : null}
                    {!card && item.status !== "ok" && <FixLinks items={item.fixes} />}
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

export function ChecklistVariant(props: { variant: VariantKey; stubs: Stubs; cards: PageCards }) {
  const { variant, stubs, cards } = props;
  if (variant === "D") {
    // Keyed by the stubs so a forced state opens its items again.
    return <VariantD key={JSON.stringify(stubs)} stubs={stubs} cards={cards} />;
  }
  if (variant === "B") {
    return <VariantB stubs={stubs} />;
  }
  if (variant === "C") {
    return <VariantC stubs={stubs} />;
  }
  return <VariantA stubs={stubs} />;
}

/** The stub panel: forces each requirement's state, and shows them all. */
export function StubPanel(props: { stubs: Stubs; onChange: (stubs: Stubs) => void }) {
  const { stubs, onChange } = props;
  return (
    <section className="border-foreground/30 flex flex-col gap-3 rounded-lg border border-dashed p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium">Prototipo: estado de cada requisito</span>
        <Button variant="outline" size="sm" onClick={() => onChange(rubensStubs)}>
          Como rubens el 14/12
        </Button>
        <Button variant="outline" size="sm" onClick={() => onChange(allPassing)}>
          Todo listo
        </Button>
      </div>
      <div className="grid gap-2 sm:grid-cols-2 sm:items-center">
        {order.map((id) => (
          <div key={id} className="contents">
            <span className="text-muted-foreground text-sm">{stubLabels[id]}</span>
            <ButtonGroup>
              {statesOf[id].map((status) => (
                <Button
                  key={status}
                  size="sm"
                  variant={stubs[id] === status ? "default" : "outline"}
                  aria-pressed={stubs[id] === status}
                  onClick={() => onChange({ ...stubs, [id]: status })}
                >
                  {statusLabels[status]}
                </Button>
              ))}
            </ButtonGroup>
          </div>
        ))}
      </div>
    </section>
  );
}

export function useStubs() {
  return useState<Stubs>(rubensStubs);
}
