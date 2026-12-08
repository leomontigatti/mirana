import { describe, expect, it } from "vite-plus/test";

import { lintProbes, text } from "./lint.test-support.ts";
import type { Diagnostic } from "./lint.test-support.ts";

// The organization object's rules a machine can judge: the repo's own `object`
// plugin (scripts/oxlint-object-plugin.mjs), and the send boundary, held by
// `no-restricted-properties` in vite.config.ts.

const probes = lintProbes("object");

// The 1-based line a diagnostic starts on.
const line = (d: Diagnostic) => d.labels[0]!.span.line;

const awaits = (...files: string[]) =>
  probes.lint(...files).filter((d) => d.code === "object(no-await-in-transaction)");

const inlines = (...files: string[]) => awaits(...files).filter((d) => text(d).includes("inline"));

const unauthorized = (...files: string[]) =>
  probes.lint(...files).filter((d) => d.code === "object(authorized-methods)");

const storageImports = (...files: string[]) =>
  probes
    .lint(...files)
    .filter(
      (d) => d.code === "eslint(no-restricted-imports)" && text(d).includes("object's methods"),
    );

const sends = (...files: string[]) =>
  probes
    .lint(...files)
    .filter((d) => d.code === "eslint(no-restricted-properties)" && text(d).includes("sending.ts"));

// Each finding's line is the line its marker comment ends.
const markedLines = (source: string) =>
  source.split("\n").flatMap((line, index) => (line.endsWith("// found") ? [index + 1] : []));

const awaitedTransactions = `declare const database: {
  transaction<T>(work: (tx: { run(): number }) => T): T;
};
declare function remote(): Promise<number>;

export const asyncArrow = () =>
  database.transaction(async (tx) => tx.run()); // found

export const asyncFunction = () =>
  database.transaction(async function (tx) { // found
    return tx.run();
  });

export const awaited = () =>
  database.transaction(async (tx) => { // found
    const value = await remote(); // found
    return value + tx.run();
  });

export const nested = () =>
  database.transaction((tx) => {
    const later = async () => { // found
      await remote(); // found
    };
    void later;
    return tx.run();
  });

export const thisDatabase = {
  database,
  run() {
    return this.database.transaction(async (tx) => tx.run()); // found
  },
};
`;

const synchronousTransactions = `declare const database: {
  transaction<T>(work: (tx: { run(): number }) => T): T;
};
declare function remote(): Promise<number>;

export async function checkThenWrite() {
  const checked = await remote();
  return database.transaction((tx) => checked + tx.run());
}

export const plain = () =>
  database.transaction(function (tx) {
    return tx.run();
  });

export const unrelated = () => [1].map(async (n) => (await remote()) + n);
`;

const passedCallbacks = `declare const database: {
  transaction<T>(work: (tx: { run(): number }) => T): T;
};
declare function remote(): Promise<number>;

async function work() {
  return (await remote()) + 1;
}

export const named = () => database.transaction(work); // found
export const wrapped = () =>
  database.transaction((async () => remote()) satisfies () => Promise<number>); // found
`;

const directSends = `declare const cloud: {
  sendText(message: { to: string; text: string }): Promise<void>;
  sendTemplate(message: { to: string }): Promise<void>;
};

export const text = () => cloud.sendText({ to: "1", text: "hola" }); // found
export const template = () => cloud.sendTemplate({ to: "1" }); // found
export const { sendText } = cloud; // found
`;

const objectMethods = `const exempt = "setUp";

abstract class Runtime {
  protected as<T>(caller: string, requirement: string, work: (acting: string) => T) {
    return requirement ? work(caller) : work("");
  }
  protected armingOnWrite<T>(work: () => T) {
    return work();
  }
}

export class Probe extends Runtime {
  #count = 0;

  constructor(
    public exposed: string, // found
    private readonly kept: string,
  ) {
    super();
    void this.kept;
  }

  viewer(caller: string) {
    return this.as(caller, "signedIn", (acting) => acting);
  }

  async awaited(caller: string) {
    return await this.as(caller, "signedIn", (acting) => acting);
  }

  setUp(input: string) {
    return this.armingOnWrite(() => input);
  }

  unchecked(input: string) { // found
    return this.armingOnWrite(() => input);
  }

  checkedLate(caller: string) { // found
    const input = caller.trim();
    return this.as(input, "signedIn", (acting) => acting);
  }

  workBefore(caller: string) { // found
    this.#count += 1;
    return this.as(caller, "signedIn", () => this.#count);
  }

  get counted() { // found
    return this.#count;
  }

  arrow = (input: string) => input; // found

  bound = this.helper.bind(this); // found

  eager(caller: string) { // found
    return this.as(caller, "signedIn", this.helper());
  }

  sequenced(caller: string) { // found
    return this.as((this.helper(), caller), "signedIn", (acting) => acting);
  }

  [exempt]() { // found
    return this.#count;
  }

  defaulted(caller: string, late = this.helper()) { // found
    return this.as(caller, "signedIn", late);
  }

  destructured({ caller }: { caller: string }) { // found
    return this.as(caller, "signedIn", (acting) => acting);
  }

  accessor stored = 0; // found

  overloaded(caller: string): string;
  overloaded(caller: string, note: string): string;
  overloaded(caller: string, note?: string) {
    return this.as(caller, "signedIn", (acting) => note ?? acting);
  }

  protected helper() {
    return () => this.#count;
  }

  #own() {
    return this.#count;
  }

  static make() {
    return 1;
  }
}
`;

describe("Organization object lint rules", { timeout: 30_000 }, () => {
  const awaitedProbe = probes.probe("awaited.ts", awaitedTransactions);

  it("reject an async callback and an await inside a transaction, nested ones included, and say why", () => {
    const found = awaits(awaitedProbe);

    expect(found.map(line)).toEqual(markedLines(awaitedTransactions));
    expect(markedLines(awaitedTransactions)).toHaveLength(7);
    expect(found.map(text).join()).toContain("double booking");
  });

  const passedProbe = probes.probe("passed.ts", passedCallbacks);

  it("reject a transaction whose callback is not written inline, which lint cannot read", () => {
    const found = inlines(passedProbe);

    expect(found.map(line)).toEqual(markedLines(passedCallbacks));
    expect(markedLines(passedCallbacks)).toHaveLength(2);
  });

  const synchronousProbe = probes.probe("synchronous.ts", synchronousTransactions);

  it("accept an await before a synchronous transaction, and async code outside one", () => {
    expect(awaits(synchronousProbe)).toEqual([]);
  });

  const object = probes.existing("src/organization/appointments.ts");

  it("accept the object's own transactions", () => {
    expect(awaits(object)).toEqual([]);
  });

  const methodsProbe = probes.probeAt(
    `src/organization/organization-lint-probe-${process.pid}.ts`,
    objectMethods,
  );

  it("reject a public method of the object that is not one call to this.as, unless the rule names it", () => {
    const found = unauthorized(methodsProbe);

    expect(found.map(line)).toEqual(markedLines(objectMethods));
    expect(markedLines(objectMethods)).toHaveLength(13);
    expect(found.map(text).join()).toContain("this.as");
  });

  const objectFiles = [
    "src/organization/organization.ts",
    "src/organization/organization-whatsapp.ts",
    "src/organization/organization-runtime.ts",
  ].map((file) => probes.existing(file));

  it("accept the object's own methods", () => {
    expect(unauthorized(...objectFiles)).toEqual([]);
  });

  const storageReads = `import { eq } from "drizzle-orm"; // found
import { drizzle } from "drizzle-orm/durable-sqlite"; // found
import type { Database } from "#/organization/database.ts"; // found
import { patient } from "#/organization/schema.ts"; // found
import { conversation } from "#/organization/whatsapp-schema.ts"; // found
import migrations from "#/organization/migrations/migrations.js"; // found
import { appointment } from "../organization/schema.ts"; // found
import { room } from "./organization/schema"; // found
import type { Writer } from "../../organization/database"; // found
import { authorize } from "#/organization/members.ts";

export const probe = [eq, drizzle, patient, conversation, migrations, appointment, room, authorize];
export type Probe = Database | Writer;
`;
  const outside = ["src/routes/_app", "src/server", "src/components", "src/lib"].map((folder) =>
    // `-` keeps the probe out of TanStack Router's route tree under src/routes.
    probes.probeAt(`${folder}/-storage-lint-probe-${process.pid}.ts`, storageReads),
  );

  it("reject the object's storage and drizzle outside the object, in routes, server functions, components and lib", () => {
    for (const file of outside) {
      expect(storageImports(file).map(line)).toEqual(markedLines(storageReads));
    }
    expect(markedLines(storageReads)).toHaveLength(9);
  });

  const inside = [
    "src/organization/appointments.ts",
    "src/organization/database.ts",
    "src/server/auth.ts",
    "src/server/auth-schema.ts",
    "src/server/whatsapp-webhook.workers.test.ts",
  ].map((file) => probes.existing(file));

  it("accept storage in the object, Better Auth's own D1 tables, and tests", () => {
    expect(storageImports(...inside)).toEqual([]);
  });

  const sendsProbe = probes.probe("sends.ts", directSends);

  it("reject sendText and sendTemplate outside the sending module, and say where a send goes", () => {
    expect(sends(sendsProbe).map(line)).toEqual(markedLines(directSends));
    expect(markedLines(directSends)).toHaveLength(3);
  });

  const sending = probes.existing("src/organization/sending.ts");
  const graphApi = probes.existing("src/organization/graph-api.ts");

  it("accept the sending module's calls and the Graph API's definitions", () => {
    expect(sends(sending, graphApi)).toEqual([]);
  });
});
