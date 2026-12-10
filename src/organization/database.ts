import { sql } from "drizzle-orm";
import type { Column, GetColumnData, SQL, SQLWrapper } from "drizzle-orm";
import { drizzle } from "drizzle-orm/durable-sqlite";
import type { DrizzleSqliteDODatabase } from "drizzle-orm/durable-sqlite";
import { migrate } from "drizzle-orm/durable-sqlite/migrator";

import migrations from "#/organization/migrations/migrations.js";
import * as usageSchema from "#/organization/assistant-usage-schema.ts";
import * as coreSchema from "#/organization/schema.ts";
import * as lateReplySchema from "#/organization/late-reply-schema.ts";
import * as webhookSchema from "#/organization/webhook-schema.ts";
import * as whatsappNumberSchema from "#/organization/whatsapp-number-schema.ts";
import * as whatsappSchema from "#/organization/whatsapp-schema.ts";

const schema = {
  ...coreSchema,
  ...whatsappSchema,
  ...whatsappNumberSchema,
  ...lateReplySchema,
  ...usageSchema,
  ...webhookSchema,
};

/**
 * The organization object's storage, through Drizzle. On this driver queries
 * and transactions are synchronous: a check and the write it guards run with
 * no `await` between them, so no other call can interleave (ADR-0008).
 */
export type Database = DrizzleSqliteDODatabase<typeof schema>;

/** A transaction, or the database itself: what a write that must commit with others takes. */
export type Writer = Parameters<Parameters<Database["transaction"]>[0]>[0] | Database;

/** What the runtime learns from the transactions an object opens. */
interface TransactionObserver {
  /** A transaction was opened: the call that opened it wrote, or tried to. */
  opened(): void;
  /** A transaction committed, having inserted into, updated or deleted from the tables named `tables`. */
  committed(tables: ReadonlySet<string>): void;
}

const writeTarget =
  /^\s*(?:insert(?:\s+or\s+\w+)?\s+into|update(?:\s+or\s+\w+)?|delete\s+from)\s+"([^"]+)"/i;

/**
 * Opens the object's storage. `observer`, when given, is told of every
 * transaction opened and, once one commits, of the tables its statements wrote:
 * the only way an area writes (`docs/agents/coding-standards.md`), so the
 * runtime knows which calls wrote, and what they changed. A transaction rolled
 * back reports no tables.
 */
export function openDatabase(
  storage: DurableObjectStorage,
  observer?: TransactionObserver,
): Database {
  if (!observer) {
    return drizzle(storage, { schema });
  }
  let written: Set<string> | null = null;
  const database = drizzle(storage, {
    schema,
    logger: {
      logQuery(query) {
        const table = writeTarget.exec(query)?.[1];
        if (!table) {
          return;
        }
        if (written) {
          written.add(table);
        } else {
          observer.committed(new Set([table]));
        }
      },
    },
  });
  const transaction = database.transaction.bind(database);
  database.transaction = (work, config) => {
    if (written) {
      const outer = written;
      const inner = new Set<string>();
      written = inner;
      try {
        const result = transaction(work, config);
        for (const table of inner) {
          outer.add(table);
        }
        return result;
      } finally {
        written = outer;
      }
    }
    observer.opened();
    const tables = new Set<string>();
    written = tables;
    try {
      const result = transaction(work, config);
      observer.committed(tables);
      return result;
    } finally {
      written = null;
    }
  };
  return database;
}

/** What a column is compared with: its values, or a query that reads them. */
type ListOf<TColumn extends Column> = readonly GetColumnData<TColumn, "raw">[] | SQLWrapper;

/**
 * `values` as one bound parameter, a JSON array SQLite reads back with
 * `json_each`: the object's SQLite binds at most 100 a query. `json_each` gives
 * a string as text, a number as an integer and a boolean as 0 or 1, as the
 * object's columns store them.
 */
function boundAsOne(values: ListOf<Column>): SQLWrapper {
  return "getSQL" in values
    ? values
    : sql`(select value from json_each(${JSON.stringify(values)}))`;
}

/**
 * `column in values`, for every query of the object: a list held in memory (a
 * turn's messages, a webhook's statuses) binds one parameter however long it
 * is, and a query that reads the list (`patientsReachedAt`) runs as a subquery.
 * Drizzle's `inArray` binds one parameter a value and is banned by lint.
 */
export function inList<TColumn extends Column>(column: TColumn, values: ListOf<TColumn>): SQL {
  return sql`${column} in ${boundAsOne(values)}`;
}

/** `column not in values`, bound as `inList` binds them. */
export function notInList<TColumn extends Column>(column: TColumn, values: ListOf<TColumn>): SQL {
  return sql`${column} not in ${boundAsOne(values)}`;
}

/** Applies every migration the object has not run yet. */
export async function migrateDatabase(database: Database): Promise<void> {
  await migrate(database, migrations);
}
