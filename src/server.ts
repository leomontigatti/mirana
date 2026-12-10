import handler from "@tanstack/react-start/server-entry";
import { WorkerEntrypoint } from "cloudflare:workers";
import type { ChannelProduct, Delivery } from "@underthing/contract";

import { authMode } from "#/server/caller.ts";
import type { WorkerEnv } from "#/server/caller.ts";
import { deliverWhatsappEvents } from "#/server/channel-delivery.ts";

export { Organization } from "#/organization/organization.ts";
export { WhatsappDirectory } from "#/server/whatsapp-directory.ts";

// The Worker: Start's handler, behind the check that refuses to serve a
// deployed Worker with no Better Auth secret (`authMode`).
export default {
  fetch(request: Request, env: WorkerEnv) {
    authMode(env, import.meta.env.DEV);
    return handler.fetch(request);
  },
} satisfies ExportedHandler<WorkerEnv>;

/** What underthing's WhatsApp channel calls, through its service binding to this Worker (ADR-0019). */
export class WhatsappChannelProduct extends WorkerEntrypoint<WorkerEnv> implements ChannelProduct {
  deliverWhatsappEvents(delivery: Delivery) {
    return deliverWhatsappEvents(this.env, delivery);
  }
}
