import { whatsappSwitchedOn } from "#/lib/whatsapp-switch.ts";

// Whether this deployment has WhatsApp on (`src/lib/whatsapp-switch.ts`), for
// the code deep in the object that no caller passes it to: where a message to
// a patient is queued, and the methods that show or send WhatsApp. The object's
// runtime records it from the Worker's env as it starts, before any method runs;
// every object of a deployment has the same env. Not read from
// `cloudflare:workers` here: the browser's build reaches this module through
// the helpers it imports from the object's areas, and cannot resolve it.

let switchedOn = false;

/** Records the Worker's setting: the object's runtime, as it starts. */
export function recordWhatsappSwitch(env: { WHATSAPP_ENABLED?: string }) {
  switchedOn = whatsappSwitchedOn(env);
}

/** Whether this deployment has WhatsApp on: off until the runtime recorded it. */
export function whatsappOn(): boolean {
  return switchedOn;
}

/**
 * `work`, for an object method that shows a patient's WhatsApp or writes to
 * them: refused as `forbidden` while the deployment has WhatsApp off.
 */
export function whileWhatsappOn<T>(work: () => T): T | { ok: false; reason: "forbidden" } {
  return whatsappOn() ? work() : { ok: false, reason: "forbidden" };
}
