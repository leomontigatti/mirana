import { WorkerEntrypoint } from "cloudflare:workers";
import type {
  ChannelProduct as ProductEntrypoint,
  Delivery,
  DeliveryResult,
} from "@underthing/contract";
import { contractVersion } from "@underthing/contract";

import { log } from "#/lib/log.ts";

import { organizationObject } from "#/server/caller.ts";
import type { WorkerEnv } from "#/server/caller.ts";

// What underthing's channel calls through its service binding to this Worker
// (ADR-0019): one organization's events of one webhook call, stored before
// the call returns, so a refusal has Meta, or the channel, send them again.
// The customer is the organization's id. Nothing here logs an event.

export async function deliverWhatsappEvents(
  env: WorkerEnv,
  delivery: Delivery,
): Promise<DeliveryResult> {
  if (delivery.contractVersion !== contractVersion) {
    log.error("channel-delivery", "a delivery in a contract version mirana does not take", {
      version: delivery.contractVersion,
    });
    return { ok: false, reason: "contractVersion" };
  }
  const result = await organizationObject(env, delivery.customerId).deliverChannelEvents(
    delivery.events,
  );
  if (!result.ok) {
    log.error("channel-delivery", "the organization could not store the delivery", {
      organizationId: delivery.customerId,
      reason: result.reason,
    });
  }
  return result.ok ? { ok: true } : { ok: false, reason: result.reason };
}

/**
 * What underthing's WhatsApp channel calls, through its service binding to
 * this Worker: the contract names it, and the channel's Worker
 * configuration binds that name. `src/server.ts` exports it.
 */
export class ChannelProduct extends WorkerEntrypoint<WorkerEnv> implements ProductEntrypoint {
  deliverWhatsappEvents(delivery: Delivery) {
    return deliverWhatsappEvents(this.env, delivery);
  }
}
