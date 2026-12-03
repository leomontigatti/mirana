import { sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { drizzle } from "drizzle-orm/durable-sqlite";
import type { DrizzleSqliteDODatabase } from "drizzle-orm/durable-sqlite";
import { migrate } from "drizzle-orm/durable-sqlite/migrator";

import migrations from "#/organization/migrations/migrations.js";
import * as usageSchema from "#/organization/assistant-usage-schema.ts";
import * as coreSchema from "#/organization/schema.ts";
import * as lateReplySchema from "#/organization/late-reply-schema.ts";
import * as webhookSchema from "#/organization/webhook-schema.ts";
import * as whatsappSchema from "#/organization/whatsapp-schema.ts";

const schema = {
  ...coreSchema,
  ...whatsappSchema,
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

/**
 * `values`, a list held in memory (a turn's messages, a webhook's statuses), as
 * a subquery for an `inArray` that binds one parameter however long it is: the
 * object's SQLite binds at most 100 a query. Where a query alone reads the list,
 * the `inArray` takes that query instead (`patientsReachedAt`).
 */
export function boundAsOne(values: string[]): SQL {
  return sql`(select value from json_each(${JSON.stringify(values)}))`;
}

/** Applies every migration the object has not run yet. */
export async function migrateDatabase(database: Database): Promise<void> {
  await migrate(database, migrations);
}
