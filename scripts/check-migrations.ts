import { execFileSync, spawnSync } from "node:child_process";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";

import { z } from "zod";

import { readCheckSettings, settingsPath } from "./check-settings.ts";
import type { CheckSettings } from "./check-settings.ts";

// Migrations on main are frozen.
//
// A migration on `main` has run in deployed databases, which record the `when` of the
// newest one applied and run only the entries later than it
// (docs/agents/coding-standards.md). So an edit to one, or a journal that does anything
// but append, leaves a deployed database on a schema the code no longer describes. This
// check compares what is staged with the commit where the branch left `origin/main`: every
// `.sql` there is unchanged here, the journal's entries there are the first of its entries
// here, and each entry after them names the next migration, later than the one before, as
// drizzle reads them. Each new migration has its SQL and its journal entry, and where the
// project bundles them, `migrations.js` imports and exports every one.

type Source = CheckSettings["migrations"][number];

const journalPath = "meta/_journal.json";
const bundlePath = "migrations.js";
const fixFor = (source: Source) => `a schema change adds a new migration (\`${source.generate}\`)`;

/** The migrations' SQL by file name, the journal's text, and the bundle's where there is one. */
export type Migrations = {
  sql: Record<string, string>;
  journal: string | undefined;
  bundle?: string | undefined;
};

const journalSchema = z.looseObject({ entries: z.unknown() });
const taggedSchema = z.object({ entries: z.array(z.looseObject({ tag: z.string() })) });
// An entry drizzle runs: the SQL it reads by `idx`, run when `when` is newer than
// the last one an object applied.
const entrySchema = z.looseObject({ idx: z.number(), when: z.number() });

function parsed(journal: string | undefined) {
  if (journal === undefined) return undefined;
  try {
    return journalSchema.parse(JSON.parse(journal));
  } catch {
    return undefined;
  }
}

// Whether the entries after `from` each name the next migration, later than the one before.
function appendsInOrder(entries: unknown[], from: number): boolean {
  const read = z.array(entrySchema).safeParse(entries);
  if (!read.success) return false;
  return read.data.every(
    (entry, index) =>
      index < from ||
      (entry.idx === index && entry.when > (read.data[index - 1]?.when ?? -Infinity)),
  );
}

function journalProblem(source: Source, base: Migrations, current: Migrations): string | undefined {
  const where = `${source.directory}/${journalPath}`;
  const before = parsed(base.journal);
  if (!before) return undefined;
  const after = parsed(current.journal);
  if (!after) return `${where}: missing or not JSON. Restore it from origin/main.`;
  const { entries: entriesBefore, ...restBefore } = before;
  const { entries: entriesAfter, ...restAfter } = after;
  const appended =
    Array.isArray(entriesBefore) &&
    Array.isArray(entriesAfter) &&
    isDeepStrictEqual(entriesAfter.slice(0, entriesBefore.length), entriesBefore) &&
    isDeepStrictEqual(restAfter, restBefore);
  if (!appended) {
    return `${where}: changed beyond appending entries to origin/main's. Restore its entries and fields from origin/main; ${fixFor(source)}.`;
  }
  if (!appendsInOrder(entriesAfter, entriesBefore.length)) {
    return `${where}: an appended entry does not name the next migration, later than the last: deployed objects would rerun a frozen one or skip it. Regenerate it with \`${source.generate}\`.`;
  }
  return undefined;
}

const tagsOf = ({ journal }: Migrations) => {
  const read = taggedSchema.safeParse(parsed(journal));
  return read.success ? read.data.entries.map(({ tag }) => tag) : [];
};

// Drizzle runs a bundled migration by its key, `m0003`, and throws when the exported map has
// none: a merge can keep the import and drop the key, so each is there twice.
function isBundled(bundle: string, tag: string): boolean {
  const key = new RegExp(`\\bm${tag.slice(0, 4)}\\b`, "g");
  return bundle.includes(`/${tag}.sql`) && (bundle.match(key) ?? []).length > 1;
}

function bundleProblems(source: Source, base: Migrations, current: Migrations): string[] {
  const { bundle } = current;
  const where = `${source.directory}/${bundlePath}`;
  if (bundle === undefined) {
    return base.bundle === undefined
      ? []
      : [`${where}: on origin/main, deleted here. Write it again with \`${source.generate}\`.`];
  }
  const left = tagsOf(current).filter((tag) => !isBundled(bundle, tag));
  return left.length === 0
    ? []
    : [
        `${where}: does not import and export ${left.join(", ")}. Write it again with \`${source.generate}\`.`,
      ];
}

// A migration this branch adds is its SQL and its journal entry: drizzle
// skips SQL the journal does not name, and fails on an entry with no SQL behind it.
function newMigrationProblems(source: Source, base: Migrations, current: Migrations): string[] {
  const onMain = new Set([...tagsOf(base), ...tagsWithSql(base)]);
  const inJournal = new Set(tagsOf(current));
  const withSql = new Set(tagsWithSql(current));
  return [...new Set([...inJournal, ...withSql])]
    .filter((tag) => !onMain.has(tag))
    .sort((left, right) => left.localeCompare(right))
    .flatMap((tag) => {
      const missing = [
        ...(withSql.has(tag) ? [] : [`its SQL, ${tag}.sql`]),
        ...(inJournal.has(tag) ? [] : [`its entry in ${journalPath}`]),
      ];
      return missing.length === 0
        ? []
        : [
            `${source.directory}: the new migration ${tag} is missing ${missing.join(" and ")}. Generate it whole with \`${source.generate}\`, and commit every file it writes.`,
          ];
    });
}

const tagsWithSql = ({ sql }: Migrations) => Object.keys(sql).map((file) => file.slice(0, -4));

export function migrationProblems(source: Source, base: Migrations, current: Migrations): string[] {
  const fix = fixFor(source);
  const isEmpty = [base, current].every(
    ({ sql, journal }) => journal === undefined && Object.keys(sql).length === 0,
  );
  if (isEmpty) return [`${source.directory}: holds no migrations. Correct it in ${settingsPath}.`];
  const sqlProblems = Object.keys(base.sql)
    .sort((left, right) => left.localeCompare(right))
    .flatMap((file) => {
      const where = `${source.directory}/${file}`;
      const now = current.sql[file];
      if (now === undefined) return `${where}: on origin/main, deleted here. Restore it; ${fix}.`;
      if (now !== base.sql[file]) {
        return `${where}: on origin/main, edited here. Deployed objects already ran it: restore it from origin/main; ${fix}.`;
      }
      return [];
    });
  const journal = journalProblem(source, base, current);
  // A journal already wrong says nothing sure about what is new.
  return journal
    ? [...sqlProblems, journal]
    : [
        ...sqlProblems,
        ...newMigrationProblems(source, base, current),
        ...bundleProblems(source, base, current),
      ];
}

const git = (args: string[]) => execFileSync("git", args, { encoding: "utf8" });

const textAt = (object: string) =>
  spawnSync("git", ["cat-file", "-e", object]).status === 0 ? git(["show", object]) : undefined;

function migrationsAt(commit: string, { directory }: Source): Migrations {
  const files = git(["ls-tree", "-r", "--name-only", commit, "--", directory])
    .split("\n")
    .filter((file) => file.endsWith(".sql"));
  const read = (file: string) => textAt(`${commit}:${directory}/${file}`);
  return {
    sql: Object.fromEntries(
      files.map((file) => [path.basename(file), git(["show", `${commit}:${file}`])]),
    ),
    journal: read(journalPath),
    bundle: read(bundlePath),
  };
}

// The staged version, which is what a commit takes; in CI it is the checkout.
function stagedMigrations({ directory }: Source): Migrations {
  const files = git(["ls-files", "--", directory])
    .split("\n")
    .filter((file) => file.endsWith(".sql"))
    .map((file) => path.basename(file));
  const read = (file: string) => textAt(`:${directory}/${file}`);
  return {
    sql: Object.fromEntries(
      files.flatMap((file) => {
        const text = read(file);
        return text === undefined ? [] : [[file, text]];
      }),
    ),
    journal: read(journalPath),
    bundle: read(bundlePath),
  };
}

function main(): void {
  if (spawnSync("git", ["rev-parse", "--verify", "--quiet", "origin/main^{commit}"]).status !== 0) {
    console.error(
      "check:migrations: origin/main is missing, so no migration can be checked against it. Run `git fetch origin main` and check again.",
    );
    process.exitCode = 1;
    return;
  }
  // Main as this branch left it: a migration merged there since is not one deleted here.
  const left = git(["merge-base", "origin/main", "HEAD"]).trim();
  const problems = readCheckSettings().migrations.flatMap((source) => {
    const base = migrationsAt(left, source);
    return migrationProblems(source, base, stagedMigrations(source));
  });
  if (problems.length === 0) return;
  console.error(
    ["The migrations here do not follow origin/main's:", ...problems.map((p) => `- ${p}`)].join(
      "\n",
    ),
  );
  process.exitCode = 1;
}

if (fileURLToPath(import.meta.url) === path.resolve(process.argv[1] ?? "")) main();
