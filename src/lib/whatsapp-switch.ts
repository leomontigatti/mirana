// WhatsApp, switched on or off for the whole deployment by the Worker setting
// `WHATSAPP_ENABLED` (docs/operations/infrastructure.md). v1 ships with it off
// (docs/domain/README.md): no WhatsApp screen shows, and the organization's
// object neither queues nor sends a message to a patient.

/**
 * Whether `env` switches WhatsApp on: only the string `"true"` does, so a
 * deployment that forgets the setting ships without WhatsApp.
 */
export function whatsappSwitchedOn(env: { WHATSAPP_ENABLED?: string }): boolean {
  return env.WHATSAPP_ENABLED === "true";
}
