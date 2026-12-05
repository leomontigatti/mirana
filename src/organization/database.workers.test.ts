import { eq } from "drizzle-orm";
import { runInDurableObject } from "cloudflare:test";
import { describe, expect, it } from "vite-plus/test";

import { openDatabase } from "#/organization/database.ts";
import type { Database } from "#/organization/database.ts";
import { setUpTestOrganization } from "#/organization/organization.test-support.ts";
import { insurer, office } from "#/organization/schema.ts";

// The tables a committed transaction reports come from the SQL Drizzle logs,
// read by a pattern (`writeTarget`): these fail if a Drizzle upgrade changes its shape.

async function reportedBy(write: (database: Database) => void) {
  const { organization } = await setUpTestOrganization();
  return runInDurableObject(organization, (_instance, state) => {
    const reports: string[][] = [];
    write(
      openDatabase(state.storage, {
        opened: () => undefined,
        committed: (tables) => reports.push([...tables]),
      }),
    );
    return reports;
  });
}

describe("the tables a transaction reports", () => {
  it("name the table an insert wrote", async () => {
    const reports = await reportedBy((database) => {
      database.transaction((tx) => {
        tx.insert(office).values({ name: "Sede Norte", address: "Calle 1" }).run();
      });
    });

    expect(reports).toEqual([["office"]]);
  });

  it("name the table an update wrote", async () => {
    const reports = await reportedBy((database) => {
      database.transaction((tx) => {
        tx.update(office).set({ name: "Sede Sur" }).where(eq(office.active, true)).run();
      });
    });

    expect(reports).toEqual([["office"]]);
  });

  it("name the table a delete wrote", async () => {
    const reports = await reportedBy((database) => {
      database.transaction((tx) => {
        tx.delete(office).where(eq(office.name, "no existe")).run();
      });
    });

    expect(reports).toEqual([["office"]]);
  });

  it("name the table an upsert wrote", async () => {
    const reports = await reportedBy((database) => {
      database.transaction((tx) => {
        tx.insert(office)
          .values({ id: "upserted", name: "Sede Este", address: "Calle 2" })
          .onConflictDoUpdate({ target: office.id, set: { name: "Sede Oeste" } })
          .run();
      });
    });

    expect(reports).toEqual([["office"]]);
  });

  it("keep the writes of a nested transaction that committed, and the outer one's after it", async () => {
    const reports = await reportedBy((database) => {
      database.transaction((tx) => {
        database.transaction((inner) => {
          inner.insert(insurer).values({ name: "OSDE", kind: "prepaga" }).run();
        });
        tx.update(office).set({ name: "Sede Sur" }).where(eq(office.name, "Sede Norte")).run();
      });
    });

    expect(reports).toEqual([["insurer", "office"]]);
  });

  it("leave a nested transaction that rolled back out of the report", async () => {
    let refusal = "";
    const reports = await reportedBy((database) => {
      database.transaction((tx) => {
        try {
          database.transaction((inner) => {
            inner.insert(office).values({ name: "Sede Norte", address: "Calle 1" }).run();
            throw new Error("refused");
          });
        } catch (error) {
          refusal = error instanceof Error ? error.message : "";
          tx.select().from(office).all();
        }
      });
    });

    expect(refusal).toBe("refused");
    expect(reports).toEqual([[]]);
  });

  it("report a write made outside a transaction", async () => {
    const reports = await reportedBy((database) => {
      database.insert(office).values({ name: "Sede Norte", address: "Calle 1" }).run();
    });

    expect(reports).toEqual([["office"]]);
  });

  it("name none for a transaction that only read", async () => {
    const reports = await reportedBy((database) => {
      database.transaction((tx) => {
        tx.select().from(office).all();
      });
    });

    expect(reports).toEqual([[]]);
  });
});
