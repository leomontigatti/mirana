import type { AssistantModel } from "#/organization/assistant-model.ts";
import { assistantReadiness } from "#/organization/assistant-readiness.ts";
import { currentCommunicationRules } from "#/organization/communication-rules.ts";
import { returnAfterHours } from "#/organization/personal-replies.ts";
import { listHandoffContacts } from "#/organization/handoff-contacts.ts";
import type { WhatsappCloud } from "#/organization/whatsapp-cloud.ts";
import type { Database } from "#/organization/database.ts";
import type { WhatsappNumber } from "#/organization/whatsapp-connection.ts";
import { activeHold } from "#/organization/whatsapp-limits.ts";
import { monthMessages } from "#/organization/month-messages.ts";
import { organizationName } from "#/organization/members.ts";
import { listTemplates } from "#/organization/templates.ts";

// The WhatsApp settings: the organization's number
// (`src/organization/whatsapp-connection.ts`) and its templates
// (`src/organization/whatsapp-templates.ts`), with the rest of what the
// assistant runs on. Who may read them is the object's concern: an admin.

/**
 * What the settings pages show: the organization's number, the hold Meta put
 * on it if any, and what Embedded Signup launches with (`null` while the channel misses a setting),
 * the templates with the setting that keeps them from being submitted, the assistant's
 * communication rules, the members who may be handoff contacts, the return
 * time, the handoff reminders, the month's WhatsApp messages, and what the
 * assistant can do and what blocks the rest.
 */
export async function getWhatsappSettings(
  database: Database,
  cloud: WhatsappCloud,
  number: WhatsappNumber,
  model: Pick<AssistantModel, "missingSetting">,
) {
  const signup = await number.launch();
  const { missing: templateMissing, templates } = listTemplates(database, cloud);
  return {
    ok: true,
    connection: number.read(),
    hold: activeHold(database, Date.now()),
    signup,
    templateMissing,
    templates,
    organizationName: organizationName(database),
    communicationRules: currentCommunicationRules(database),
    handoffContacts: listHandoffContacts(database).members,
    returnAfterHours: returnAfterHours(database),
    messages: monthMessages(database),
    businessAccountId: cloud.businessAccountId(),
    assistant: assistantReadiness(database, model),
  } as const;
}
