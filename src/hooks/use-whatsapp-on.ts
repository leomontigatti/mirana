import { useRouteContext } from "@tanstack/react-router";

/**
 * Whether the deployment has WhatsApp on (`src/lib/whatsapp-switch.ts`), as the
 * signed-in shell read it: off, no WhatsApp screen, link or mark shows.
 */
export function useWhatsappOn(): boolean {
  return useRouteContext({ from: "/_app", select: (context) => context.whatsappOn });
}
