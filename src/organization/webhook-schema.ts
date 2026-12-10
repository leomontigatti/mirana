import { index, sqliteTable, text } from "drizzle-orm/sqlite-core";

import type { MessageChange } from "#/lib/whatsapp-messages.ts";

import { id, instant, timestamps } from "#/organization/schema-columns.ts";

// What the object keeps of Meta's webhook calls beyond their events, in a
// schema file of its own beside `schema.ts` and `whatsapp-schema.ts`
// (`drizzle.organization.config.ts`).

/**
 * One element of a signed webhook call mirana could not read, a message
 * or a status, as Meta sent it (`src/organization/rejected-webhook-events.ts`):
 * sealed with the organization's key, for a later redrive, and deleted once
 * its retention ends. Meta does not send it again.
 */
export const rejectedWebhookEvent = sqliteTable(
  "rejected_webhook_event",
  {
    id: id(),
    /**
     * The channel's key for the element (ADR-0019), so the same element
     * delivered again is kept once; `null` for one Meta's webhook gave mirana
     * directly, which Meta never sends again once answered.
     */
    key: text("key").unique(),
    /** The element's JSON, sealed. */
    element: text("element").notNull(),
    /** Where in the element the shape broke, as Zod's issue paths: keys and indexes, no values. */
    issues: text("issues", { mode: "json" }).$type<string[]>().notNull(),
    createdAt: timestamps.createdAt,
  },
  (table) => [index("rejected_webhook_event_created_idx").on(table.createdAt)],
);

/**
 * Every edit and deletion made on WhatsApp, as the channel delivered it
 * (`src/organization/message-changes.ts`): kept once by its WhatsApp id, so
 * one Meta delivers again changes nothing; applied, in Meta's order, once its
 * message is stored; dropped once Meta would no longer deliver it again.
 */
export const messageChange = sqliteTable(
  "message_change",
  {
    id: id(),
    /** The change's own WhatsApp id. */
    whatsappId: text("whatsapp_id").notNull().unique(),
    /** The WhatsApp id of the message it changes. */
    originalId: text("original_id").notNull(),
    change: text("change", { mode: "json" }).$type<MessageChange>().notNull(),
    /** When it was applied; `null` while its message is not stored. */
    appliedAt: instant("applied_at"),
    createdAt: timestamps.createdAt,
  },
  (table) => [
    index("message_change_original_idx").on(table.originalId),
    index("message_change_created_idx").on(table.createdAt),
  ],
);

/**
 * The newest Meta time applied for each thing an event about a template or
 * the number updates (`src/organization/event-times.ts`): an event strictly
 * older is one Meta repeated, and is dropped.
 */
export const eventTime = sqliteTable("event_time", {
  /** What the event updates, such as `disabled` or `templateStatus:<Meta id>`. */
  thing: text("thing").primaryKey(),
  at: instant("at").notNull(),
});
