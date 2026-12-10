import { and, eq, isNull, max, not, or } from "drizzle-orm";

import { present } from "#/lib/present.ts";
import { reactionType } from "#/lib/reactions.ts";

import type { Writer } from "#/organization/database.ts";
import { whatsappMessage } from "#/organization/whatsapp-schema.ts";

// When the patient last wrote, which opens the conversation's window
// (`src/lib/conversation-window.ts`): read by what stores messages and by
// what hands a conversation off, apart from both.

/** A reaction the patient took back (`takesBack`), in SQL. */
const takenBack = present(
  and(
    eq(whatsappMessage.type, reactionType),
    or(isNull(whatsappMessage.text), eq(whatsappMessage.text, "")),
  ),
  "and() of two conditions is a condition",
);

/** When the patient last wrote in `conversationId`, which opens its window. */
export function lastIncomingAt(database: Writer, conversationId: string) {
  const last = database
    .select({ at: max(whatsappMessage.sentAt) })
    .from(whatsappMessage)
    .where(
      and(
        eq(whatsappMessage.conversationId, conversationId),
        eq(whatsappMessage.direction, "incoming"),
        not(takenBack),
      ),
    )
    .get();
  return last?.at ?? null;
}
