import { getTableName, is } from "drizzle-orm";
import { SQLiteTable } from "drizzle-orm/sqlite-core";
import { describe, expect, it } from "vite-plus/test";

import * as usageSchema from "#/organization/assistant-usage-schema.ts";
import * as lateReplySchema from "#/organization/late-reply-schema.ts";
import { silentTables, topicsOf } from "#/organization/live-topics.ts";
import * as coreSchema from "#/organization/schema.ts";
import * as webhookSchema from "#/organization/webhook-schema.ts";
import * as whatsappSchema from "#/organization/whatsapp-schema.ts";

const schemaTableNames = [coreSchema, whatsappSchema, lateReplySchema, usageSchema, webhookSchema]
  .flatMap((schema) => Object.values<unknown>(schema))
  .flatMap((value) => (is(value, SQLiteTable) ? [getTableName(value)] : []));

const silentTableNames = new Set(silentTables.map(getTableName));

describe("the tables a live topic reads", () => {
  it("leave no table of the organization's schema unclassified", () => {
    const unclassified = schemaTableNames.filter(
      (name) => topicsOf(new Set([name])).length === 0 && !silentTableNames.has(name),
    );

    expect(unclassified).toEqual([]);
  });

  it("keep a table in a topic out of the silent list", () => {
    const signalling = [...silentTableNames].filter((name) => topicsOf(new Set([name])).length > 0);

    expect(signalling).toEqual([]);
  });
});
