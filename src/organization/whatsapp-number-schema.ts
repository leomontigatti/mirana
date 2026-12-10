import { sql } from "drizzle-orm";
import { check, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

import { connectionModes, connectionStates, numberHoldReasons } from "#/lib/whatsapp.ts";

import { instant, timestamps } from "#/organization/schema-columns.ts";

// The organization's WhatsApp number: its connection and what Meta limits it
// by, in a schema file of their own beside `whatsapp-schema.ts`
// (`drizzle.organization.config.ts`).

/**
 * The organization's WhatsApp number, as underthing's channel connected it
 * through Embedded Signup (`src/organization/whatsapp-connection.ts`): one row
 * at most, the object's copy of the channel's connection. The channel keeps
 * the token and the PIN; the object holds neither.
 */
export const whatsappConnection = sqliteTable(
  "whatsapp_connection",
  {
    // Always 1: an organization connects one number.
    id: integer("id").primaryKey(),
    businessAccountId: text("business_account_id").notNull(),
    phoneNumberId: text("phone_number_id").notNull(),
    /** As Meta formats it, such as `+54 9 351 555-0100`. */
    displayNumber: text("display_number").notNull(),
    /** Meta's messaging limit, such as `TIER_250`. */
    messagingLimit: text("messaging_limit"),
    state: text("state", { enum: connectionStates }).notNull(),
    /** Meta's words on a failed connection. */
    failureReason: text("failure_reason"),
    /** A new number on the Cloud API alone, or the practice's WhatsApp Business app number kept beside it. */
    mode: text("mode", { enum: connectionModes }).notNull().default("cloudApi"),
    /** When the channel connected it, which names the connection in the channel's events. */
    connectedAt: instant("connected_at").notNull().default(0),
    /** The admin who connected it. */
    connectedBy: text("connected_by").notNull(),
    ...timestamps,
  },
  (table) => [check("whatsapp_connection_one_row", sql`${table.id} = 1`)],
);

/**
 * Why the organization's number cannot start conversations for now
 * (docs/domain/messages.md § When Meta limits the number): one row at most,
 * until a time or, when `until` is null, until Meta lifts it. It belongs to
 * the account Meta limited, the configured test number's included, so it
 * outlives no change of account.
 */
export const whatsappNumberHold = sqliteTable(
  "whatsapp_number_hold",
  {
    // Always 1: an organization sends from one number.
    id: integer("id").primaryKey(),
    reason: text("reason", { enum: numberHoldReasons }).notNull(),
    until: instant("until"),
    ...timestamps,
  },
  (table) => [check("whatsapp_number_hold_one_row", sql`${table.id} = 1`)],
);

/**
 * A restriction of another kind than business-started messaging that Meta
 * says is in force on the account, by Meta's word for it
 * (`RESTRICTED_CUSTOMER_INITIATED_MESSAGING`): the list Meta sent last
 * (`whatsapp-limits.ts`), so each new one warns the admins once.
 */
export const whatsappOtherRestriction = sqliteTable("whatsapp_other_restriction", {
  type: text("type").primaryKey(),
  /** `null`: until Meta lifts it. */
  until: instant("until"),
});
