import { getTableName, is } from "drizzle-orm";
import { SQLiteTable } from "drizzle-orm/sqlite-core";
import { describe, expect, it } from "vite-plus/test";

import { silentTables, topicsOf } from "#/organization/live-topics.ts";
import type * as schema from "#/organization/schema.ts";

const schemaModules = import.meta.glob<typeof schema>("/src/organization/*schema.ts", {
  eager: true,
});

const schemaTableNames = Object.values(schemaModules)
  .flatMap((schema) => Object.values(schema))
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
