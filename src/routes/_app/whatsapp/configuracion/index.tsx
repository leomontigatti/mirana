import { createFileRoute } from "@tanstack/react-router";

import { RefusalMessage } from "#/components/admin-form.tsx";
import { templateRefusalMessages } from "#/lib/whatsapp-template-copy.ts";
import { getWhatsappSettings } from "#/server/whatsapp.functions.ts";

import { AssistantStatus } from "#/routes/_app/whatsapp/configuracion/-assistant-status.tsx";
import { CommunicationRulesSection } from "#/routes/_app/whatsapp/configuracion/-communication-rules.tsx";
import { MessagesSection } from "#/routes/_app/whatsapp/configuracion/-messages.tsx";
import { ReturnTimeSection } from "#/routes/_app/whatsapp/configuracion/-return-time.tsx";
import { SandboxSection } from "#/routes/_app/whatsapp/configuracion/-sandbox.tsx";

export const Route = createFileRoute("/_app/whatsapp/configuracion/")({
  head: () => ({ meta: [{ title: "Configuración · mirana" }] }),
  loader: () => getWhatsappSettings(),
  component: WhatsappSettings,
});

function WhatsappSettings() {
  const settings = Route.useLoaderData();
  if (!settings.ok) {
    return <RefusalMessage message={templateRefusalMessages[settings.reason]} />;
  }
  return (
    <div className="flex flex-col gap-6">
      <AssistantStatus settings={settings} />
      <CommunicationRulesSection settings={settings} />
      <ReturnTimeSection settings={settings} />
      <MessagesSection settings={settings} />
      <SandboxSection />
    </div>
  );
}
