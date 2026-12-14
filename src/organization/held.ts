import { eq } from "drizzle-orm";

import type { Writer } from "#/organization/database.ts";
import { conversation } from "#/organization/whatsapp-schema.ts";

/**
 * Whether a member (`conversation-holds.ts`) or the practice's phone
 * (`phone-replies.ts`) holds `conversationId`, so the assistant stays silent
 * in it and changes nothing.
 */
export function isHeld(database: Writer, conversationId: string) {
  const found = database
    .select({ heldBy: conversation.heldBy, heldByPhone: conversation.heldByPhone })
    .from(conversation)
    .where(eq(conversation.id, conversationId))
    .get();
  return found?.heldBy != null || found?.heldByPhone === true;
}
