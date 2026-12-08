import { describe, expect, it } from "vite-plus/test";

import { lintProbes, text } from "./lint.test-support.ts";

// Drizzle's `inArray` and `notInArray` bind a parameter per value, past the 100
// the object's SQLite allows a query: every list goes through `inList` in
// src/organization/database.ts instead (`no-restricted-imports` in vite.config.ts).

const probes = lintProbes("query");

const bans = (...files: string[]) =>
  probes
    .lint(...files)
    .filter((d) => d.code === "eslint(no-restricted-imports)" && text(d).includes("inList"));

const drizzleLists = `import { eq, inArray, notInArray } from "drizzle-orm";
import { inArray as fromSql } from "drizzle-orm/sql";
import { notInArray as fromExpressions } from "drizzle-orm/sql/expressions";
import { inArray as fromConditions } from "drizzle-orm/sql/expressions/conditions";
import { notInArray as fromSqliteCore } from "drizzle-orm/sqlite-core/expressions";
import { inArray as fromPgCore } from "drizzle-orm/pg-core/expressions";

export const lists = [eq, inArray, notInArray, fromSql, fromExpressions, fromConditions, fromSqliteCore, fromPgCore];
`;

// The import each finding names, as "module: name".
const named = (found: ReturnType<typeof bans>) =>
  new Set(
    found.map((d) =>
      /'(\w+)' import from '([^']+)'/.exec(d.message)?.slice(1).reverse().join(": "),
    ),
  );

const everyBan = new Set([
  "drizzle-orm: inArray",
  "drizzle-orm: notInArray",
  "drizzle-orm/sql: inArray",
  "drizzle-orm/sql/expressions: notInArray",
  "drizzle-orm/sql/expressions/conditions: inArray",
  "drizzle-orm/sqlite-core/expressions: notInArray",
  "drizzle-orm/pg-core/expressions: inArray",
]);

const namespaced = `import * as drizzle from "drizzle-orm";

export const list = drizzle.inArray;
`;

describe("Query lint rules", { timeout: 30_000 }, () => {
  const listProbe = probes.probe("drizzle-lists.ts", drizzleLists);

  it("reject inArray and notInArray from every drizzle-orm module that exports them, pointing to inList", () => {
    expect(named(bans(listProbe))).toEqual(everyBan);
  });

  const namespaceProbe = probes.probe("drizzle-namespace.ts", namespaced);

  it("reject a namespace import of drizzle-orm, which reaches them", () => {
    expect(bans(namespaceProbe)).toHaveLength(1);
  });

  // Overrides that restate `no-restricted-imports` replace it whole; these two
  // folders' overrides keep the ban (the object's own storage exemption included).
  const overridden = ["src/hooks", "src/organization"].map((folder) => ({
    folder,
    probe: probes.probeAt(`${folder}/drizzle-lists-lint-probe-${process.pid}.ts`, drizzleLists),
  }));

  it.each(overridden)("reject them in $folder, whose override restates the rule", ({ probe }) => {
    expect(named(bans(probe))).toEqual(everyBan);
  });
});
