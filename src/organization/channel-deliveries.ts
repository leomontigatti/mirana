import type { ChannelEvent } from "@underthing/contract";

import { readChannelEvents } from "#/lib/channel-events.ts";

import type { Database } from "#/organization/database.ts";
import type { OrganizationCipher } from "#/organization/encryption.ts";
import { applyWaitingChanges, storeMessageChanges } from "#/organization/message-changes.ts";
import { storePhoneReplies } from "#/organization/phone-replies.ts";
import { keepRejectedWebhookEvents } from "#/organization/rejected-webhook-events.ts";
import { failRefusedConnection, organizationIdIn } from "#/organization/whatsapp-connection.ts";
import type { WhatsappNumber } from "#/organization/whatsapp-connection.ts";
import { storeWhatsappEvents } from "#/organization/whatsapp-messages.ts";

// What underthing's channel delivers to the organization (ADR-0019), stored
// before the call returns: a refusal has the channel, or Meta, send it again.

/**
 * Stores a delivery: the elements to keep sealed first, so a refusal leaves
 * both for the retry, then the events, each stored once. Refused by an object
 * no organization was set up in, so a stale mapping fails loudly.
 */
const noEvents = {
  messages: [],
  statuses: [],
  templateStatuses: [],
  templateCategories: [],
  numberEvents: [],
};

export async function storeChannelEvents(
  database: Database,
  number: WhatsappNumber,
  cipherOf: (organizationId: string) => Promise<OrganizationCipher | null>,
  delivered: readonly ChannelEvent[],
) {
  if (!organizationIdIn(database)) {
    return { ok: false, reason: "notSetUp" } as const;
  }
  const { events, phoneReplies, messageChanges, refusedTokens, connectionChanges, rejected } =
    readChannelEvents(delivered);
  if (rejected.length > 0) {
    const kept = await keepRejectedWebhookEvents(database, cipherOf, rejected);
    if (!kept.ok) {
      return kept;
    }
  }
  // The changes first, so an echo deleted already closes nothing; then in the
  // order they happened: an echo after the messages it answers, and its own
  // statuses after it, so they find it; then the changes that waited for them.
  storeMessageChanges(database, messageChanges);
  const echoed = new Set(phoneReplies.map((reply) => reply.whatsappId));
  const ofEchoes = events.statuses.filter((status) => echoed.has(status.whatsappId));
  storeWhatsappEvents(database, {
    ...events,
    statuses: events.statuses.filter((status) => !echoed.has(status.whatsappId)),
  });
  storePhoneReplies(database, phoneReplies);
  if (ofEchoes.length > 0) {
    storeWhatsappEvents(database, { ...noEvents, statuses: ofEchoes });
  }
  applyWaitingChanges(database);
  if (refusedTokens.length > 0 || connectionChanges.length > 0) {
    database.transaction((tx) => {
      for (const refused of refusedTokens) {
        failRefusedConnection(tx, refused);
      }
      for (const change of connectionChanges) {
        number.storeConnectionChange(tx, change);
      }
    });
  }
  return { ok: true } as const;
}
