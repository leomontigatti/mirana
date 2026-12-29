import { Link } from "@tanstack/react-router";
import { CircleAlertIcon, CircleCheckIcon, TriangleAlertIcon } from "lucide-react";
import { useState } from "react";

import { RecordSection } from "#/components/record-section.tsx";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "#/components/shadcn/accordion.tsx";
import type { ReadinessStatus } from "#/lib/assistant-readiness.ts";
import type { getWhatsappSettings } from "#/server/whatsapp.functions.ts";

import {
  requirementsCopy,
  seeLinkParts,
  summaryText,
} from "#/routes/_app/whatsapp/configuracion/-assistant-status-copy.ts";
import type {
  RequirementCopy,
  RequirementId,
} from "#/routes/_app/whatsapp/configuracion/-assistant-status-copy.ts";
import { NumberSection } from "#/routes/_app/whatsapp/configuracion/-number.tsx";

// "Estado del asistente" (#598), at the top of the WhatsApp settings: one
// accordion item per requirement, open while it is not met, saying what the
// assistant does meanwhile and linking the pages that fix it. The number's own
// details and its button sit in the number's item.

type Settings = Extract<Awaited<ReturnType<typeof getWhatsappSettings>>, { ok: true }>;

const statusIcons = {
  ok: <CircleCheckIcon className="text-success size-4 shrink-0" aria-label="Listo" />,
  warn: <TriangleAlertIcon className="text-warning size-4 shrink-0" aria-label="A medias" />,
  fail: <CircleAlertIcon className="text-destructive size-4 shrink-0" aria-label="Falta" />,
} satisfies Record<ReadinessStatus, React.ReactNode>;

/** What the assistant does meanwhile, then `Ver a, b y c.`, only the page names linked. */
function Description({ item }: { item: RequirementCopy }) {
  return (
    <p className="text-muted-foreground">
      {item.description}
      {seeLinkParts(item.links).map(({ link, before }) => (
        <span key={link.label}>
          {before}
          <Link to={link.to} className="hover:text-primary underline underline-offset-4">
            {link.label}
          </Link>
        </span>
      ))}
      {item.links.length > 0 && "."}
    </p>
  );
}

export function AssistantStatus({ settings }: { settings: Settings }) {
  const contacts = settings.handoffContacts
    .filter((one) => one.handoffContact)
    .map((one) => one.name);
  const items = requirementsCopy(settings.assistant, contacts);
  const pending = items.filter((item) => item.status !== "ok").map((item) => item.id);
  // The items not met open when the page loads; a later change leaves them as the admin left them.
  const [open, setOpen] = useState<RequirementId[]>(pending);

  return (
    <RecordSection title="Estado del asistente">
      <div className="flex flex-col gap-2">
        <p className="text-muted-foreground text-sm">{summaryText(pending.length)}</p>
        <Accordion multiple value={open} onValueChange={(value: RequirementId[]) => setOpen(value)}>
          {items.map((item) => (
            <AccordionItem key={item.id} value={item.id}>
              <AccordionTrigger>
                <span className="flex items-start gap-2.5">
                  <span className="mt-0.5">{statusIcons[item.status]}</span>
                  {item.title}
                </span>
              </AccordionTrigger>
              {/* The number's panel stays mounted while collapsed, so a signup still waiting keeps its pending state and its error. */}
              <AccordionContent keepMounted={item.id === "number"}>
                <div className="flex flex-col pl-6.5">
                  <Description item={item} />
                  {item.id === "number" && <NumberSection settings={settings} />}
                </div>
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </RecordSection>
  );
}
