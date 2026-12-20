import { env } from "cloudflare:workers";

import { whatsappSwitchedOn } from "#/lib/whatsapp-switch.ts";

/**
 * Whether this deployment has WhatsApp on (`src/lib/whatsapp-switch.ts`): read
 * from the Worker's env where a message to a patient is queued, deep in a
 * transaction no caller passes it to.
 */
export function whatsappOn(): boolean {
  return whatsappSwitchedOn(env);
}
