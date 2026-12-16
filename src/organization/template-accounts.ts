import { inList } from "#/organization/database.ts";
import type { Writer } from "#/organization/database.ts";
import { whatsappConnection } from "#/organization/whatsapp-number-schema.ts";
import { whatsappTemplate } from "#/organization/whatsapp-schema.ts";

// Which WhatsApp Business account a template version belongs to (#618), for
// every query that asks whether a template goes: the outbox, the messages it
// queues, the medical services' picks and the templates' own pages.

/**
 * The versions on the WhatsApp Business account the number is connected to
 * now. Meta keeps a template on the account it was submitted to, so a version
 * of another account does not go from this number, and Meta no longer answers
 * for it (#618): the template is submitted again, to this account.
 */
export function onConnectedAccount(database: Writer) {
  return inList(
    whatsappTemplate.businessAccountId,
    database.select({ id: whatsappConnection.businessAccountId }).from(whatsappConnection),
  );
}
