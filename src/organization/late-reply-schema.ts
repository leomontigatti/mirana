import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

import { lateReplyStates } from "#/lib/conversation-holds.ts";

import { member } from "#/organization/schema.ts";
import { flag, id, timestamps } from "#/organization/schema-columns.ts";
import { conversation, outboxMessage, whatsappMessage } from "#/organization/whatsapp-schema.ts";

// The late replies, in a schema file of their own beside `whatsapp-schema.ts`
// (`drizzle.organization.config.ts`).

/**
 * A member's reply written after the conversation's window closed
 * (`src/organization/late-replies.ts`): held until the patient answers the
 * reopen template it waits behind, then sent as they wrote it. The reply
 * never goes into the template.
 */
export const lateReply = sqliteTable(
  "late_reply",
  {
    id: id(),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversation.id),
    writtenBy: text("written_by")
      .notNull()
      .references(() => member.userId),
    /** The reply as the patient will read it, under its writer's name. */
    text: text("text").notNull(),
    /** Whether its writer is a practitioner who keeps clinical records, who may answer a handoff to the practitioner. */
    keepsRecords: flag("keeps_records").notNull(),
    /** The patients the number reached when it was written: it goes only while it still reaches each. */
    patientIds: text("patient_ids", { mode: "json" }).$type<string[]>().notNull(),
    state: text("state", { enum: lateReplyStates }).notNull().default("waiting"),
    /** The alarm's tries at settling it that threw: at `maxLateReplyAttempts` it stops waiting. */
    attempts: integer("attempts").notNull().default(0),
    /** The reopen template it waits behind, which later replies before the patient answers share. */
    reopenId: text("reopen_id")
      .notNull()
      .references(() => outboxMessage.id),
    /** The message it went as, once delivered. */
    whatsappMessageId: text("whatsapp_message_id").references(() => whatsappMessage.id),
    ...timestamps,
  },
  (table) => [index("late_reply_state_idx").on(table.state, table.conversationId)],
);
