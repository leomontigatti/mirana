import { describe, expect, test } from "vite-plus/test";

import { migrationProblems } from "./check-migrations.ts";
import type { Migrations } from "./check-migrations.ts";

const entry = (idx: number) => ({
  idx,
  version: "6",
  when: 1_793_980_048_235 + idx,
  tag: `000${idx}_organization`,
  breakpoints: true,
});

const journalOf = (entries: unknown[], dialect = "sqlite") =>
  JSON.stringify({ version: "7", dialect, entries }, null, 2);

// As drizzle writes it: an import and a line in the exported map for each migration.
const bundleOf = (...indexes: number[]) =>
  [
    ...indexes.map((idx) => `import m000${idx} from './000${idx}_organization.sql';`),
    "export default { journal, migrations: {",
    ...indexes.map((idx) => `m000${idx},`),
    "} }",
  ].join("\n");

const source = { directory: "migrations", generate: "pnpm generate" };

const main: Migrations = {
  sql: {
    "0000_organization.sql": "CREATE TABLE a (id integer);",
    "0001_organization.sql": "CREATE TABLE b (id integer);",
  },
  journal: journalOf([entry(0), entry(1)]),
};

describe("frozen migrations", () => {
  test("passes the migrations on main unchanged, with a new one appended", () => {
    expect(
      migrationProblems(source, main, {
        sql: { ...main.sql, "0002_organization.sql": "CREATE TABLE c (id integer);" },
        journal: journalOf([entry(0), entry(1), entry(2)]),
      }),
    ).toEqual([]);
  });

  test("passes a journal written with other whitespace", () => {
    expect(
      migrationProblems(source, main, {
        ...main,
        journal: JSON.stringify({ version: "7", dialect: "sqlite", entries: [entry(0), entry(1)] }),
      }),
    ).toEqual([]);
  });

  test("reports a migration on main that was edited or deleted", () => {
    const problems = migrationProblems(source, main, {
      ...main,
      sql: { "0000_organization.sql": "CREATE TABLE a (id integer, name text);" },
    });
    expect(problems).toHaveLength(2);
    expect(problems[0]).toContain("0000_organization.sql");
    expect(problems[0]).toContain("edited");
    expect(problems[1]).toContain("0001_organization.sql");
    expect(problems[1]).toContain("deleted");
  });

  test("reports a journal entry on main that was changed, removed or moved", () => {
    for (const entries of [
      [entry(0), { ...entry(1), when: 1 }],
      [entry(0)],
      [entry(1), entry(0)],
      [entry(0), entry(2), entry(1)],
    ]) {
      const problems = migrationProblems(source, main, { ...main, journal: journalOf(entries) });
      expect(problems).toHaveLength(1);
      expect(problems[0]).toContain("_journal.json");
    }
  });

  test("reports an appended entry that reuses a migration, skips one or is not later than the last", () => {
    for (const appended of [
      { ...entry(0), when: entry(1).when + 1 },
      entry(3),
      { ...entry(2), when: entry(1).when },
    ]) {
      const problems = migrationProblems(source, main, {
        sql: { ...main.sql, "0002_organization.sql": "CREATE TABLE c (id integer);" },
        journal: journalOf([entry(0), entry(1), appended]),
      });
      expect(problems).toHaveLength(1);
      expect(problems[0]).toContain("next migration");
    }
  });

  test("reports a journal whose other fields changed, or that cannot be read", () => {
    for (const journal of [journalOf([entry(0), entry(1)], "postgresql"), "{", undefined]) {
      const problems = migrationProblems(source, main, { ...main, journal });
      expect(problems).toHaveLength(1);
      expect(problems[0]).toContain("_journal.json");
    }
  });

  const added = { "0002_organization.sql": "CREATE TABLE c (id integer);" };
  const journal = journalOf([entry(0), entry(1), entry(2)]);

  test("reports a new migration without its SQL, its journal entry or its bundle import", () => {
    const sql = { ...main.sql, ...added };
    const bundle = bundleOf(0, 1);
    for (const [current, missing] of [
      [{ ...main, journal }, "0002_organization.sql"],
      [{ ...main, sql }, "meta/_journal.json"],
      [{ sql, journal, bundle }, "migrations.js"],
    ] as const) {
      const problems = migrationProblems(source, main, current);
      expect(problems).toHaveLength(1);
      expect(problems[0]).toContain(missing);
    }
  });

  test("passes a new migration its bundle imports and exports", () => {
    const sql = { ...main.sql, ...added };
    expect(migrationProblems(source, main, { sql, journal, bundle: bundleOf(0, 1, 2) })).toEqual(
      [],
    );
  });

  test("reports a migration the bundle imports and does not export, one on main too", () => {
    const sql = { ...main.sql, ...added };
    for (const exported of ["m0002", "m0000"]) {
      const bundle = bundleOf(0, 1, 2).replace(`${exported},\n`, "");
      const problems = migrationProblems(source, main, { sql, journal, bundle });
      expect(problems).toHaveLength(1);
      expect(problems[0]).toContain(`000${exported.slice(-1)}_organization`);
    }
  });

  test("reports a bundle on main that was deleted", () => {
    const problems = migrationProblems(source, { ...main, bundle: bundleOf(0, 1) }, main);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("migrations.js");
  });

  test("reports a directory that holds no migrations, as a misspelled one does", () => {
    const none: Migrations = { sql: {}, journal: undefined };
    const problems = migrationProblems(source, none, none);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("scripts/checks.json");
  });

  test("checks the first migration of a project that has none on main", () => {
    const none: Migrations = { sql: {}, journal: undefined };
    const problems = migrationProblems(source, none, { sql: added, journal: undefined });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("meta/_journal.json");
  });
});
