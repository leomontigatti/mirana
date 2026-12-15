import { createFileRoute, useNavigate } from "@tanstack/react-router";
import * as z from "zod";

import { RefusalMessage } from "#/components/admin-form.tsx";
import { PrototypeSwitcher } from "#/components/prototype-switcher.tsx";
import { templateRefusalMessages } from "#/lib/whatsapp-template-copy.ts";
import { getWhatsappSettings } from "#/server/whatsapp.functions.ts";

import {
  ChecklistVariant,
  StubPanel,
  useStubs,
  variants,
} from "#/routes/_app/whatsapp/configuracion/-checklist-prototype.tsx";
import { VariantE } from "#/routes/_app/whatsapp/configuracion/-checklist-prototype-e.tsx";
import { VariantD } from "#/routes/_app/whatsapp/configuracion/-checklist-prototype-d.tsx";
import { CommunicationRulesSection } from "#/routes/_app/whatsapp/configuracion/-communication-rules.tsx";
import { HandoffContactsSection } from "#/routes/_app/whatsapp/configuracion/-handoff-contacts.tsx";
import { MessagesSection } from "#/routes/_app/whatsapp/configuracion/-messages.tsx";
import { NumberSection } from "#/routes/_app/whatsapp/configuracion/-number.tsx";
import { ReturnTimeSection } from "#/routes/_app/whatsapp/configuracion/-return-time.tsx";
import { SandboxSection } from "#/routes/_app/whatsapp/configuracion/-sandbox.tsx";

export const Route = createFileRoute("/_app/whatsapp/configuracion/")({
  head: () => ({ meta: [{ title: "Configuración · mirana" }] }),
  // PROTOTYPE (#598): which checklist variant shows.
  validateSearch: z.object({
    variant: z.enum(["A", "B", "C", "D", "E"]).optional().catch(undefined),
  }),
  loader: () => getWhatsappSettings(),
  component: WhatsappSettings,
});

function WhatsappSettings() {
  const settings = Route.useLoaderData();
  const { variant = "A" } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const [stubs, setStubs] = useStubs();
  if (!settings.ok) {
    return <RefusalMessage message={templateRefusalMessages[settings.reason]} />;
  }
  return (
    <div className="flex flex-col gap-6">
      <StubPanel stubs={stubs} onChange={setStubs} />
      {variant === "E" && <VariantE stubs={stubs} />}
      {variant === "D" && (
        // Keyed by the stubs so a forced state opens its items again.
        <VariantD
          key={JSON.stringify(stubs)}
          stubs={stubs}
          cards={{ number: <NumberSection settings={settings} /> }}
        />
      )}
      {variant !== "D" && variant !== "E" && <ChecklistVariant variant={variant} stubs={stubs} />}
      {/* PROTOTYPE (#598): D holds the number in its item, and links to the contacts. */}
      {variant !== "D" && <NumberSection settings={settings} />}
      <CommunicationRulesSection settings={settings} />
      {variant !== "D" && <HandoffContactsSection settings={settings} />}
      <ReturnTimeSection settings={settings} />
      <MessagesSection settings={settings} />
      <SandboxSection />
      <PrototypeSwitcher
        variants={variants}
        current={variant}
        onChange={(key) => void navigate({ search: { variant: key }, replace: true })}
      />
    </div>
  );
}
