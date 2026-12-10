import { describe, expect, it } from "vite-plus/test";

import { lintProbes, text } from "./lint.test-support.ts";
import type { Diagnostic } from "./lint.test-support.ts";

// The testing rules a machine can judge: the repo's own `tests` plugin
// (scripts/oxlint-tests-plugin.mjs).

const probes = lintProbes("tests");

// The 1-based line a diagnostic starts on.
const line = (d: Diagnostic) => d.labels[0]!.span.line;

const sleeps = (...files: string[]) =>
  probes.lint(...files).filter((d) => d.code === "tests(no-sleep-poll)");

const internalMocks = (...files: string[]) =>
  probes.lint(...files).filter((d) => d.code === "tests(mock-only-boundaries)");

const bareGotos = (...files: string[]) =>
  probes.lint(...files).filter((d) => d.code === "tests(no-bare-goto)");

// Each finding's line is the line its marker comment ends.
const markedLines = (source: string) =>
  source.split("\n").flatMap((line, index) => (line.endsWith("// found") ? [index + 1] : []));

const mocks = `import { vi } from "vite-plus/test";

const target = "#/organization/whatsapp-channel.ts";

vi.mock(import("#/organization/whatsapp-channel.ts"));
vi.mock("#/organization/assistant-model.ts");
vi.doMock(import("#/organization/accounts.ts"));
vi.mock(import("#/organization/appointments.ts")); // found
vi.mock("#/lib/dates.ts"); // found
vi.doMock(import("#/organization/members.ts")); // found
vi.mock(target); // found
`;

const gotos = `import type { Page } from "@playwright/test";

declare const page: Page;
declare const admin: Page;

export async function load() {
  await page.goto("/agenda"); // found
  await admin.goto("/pacientes", { waitUntil: "networkidle" }); // found
  await page["goto"]("/licencias"); // found
  await page.reload();
}
`;

const loopedSleeps = `import { setTimeout as delay } from "node:timers/promises";
import * as timers from "timers/promises";
import { scheduler as nodeScheduler } from "node:timers/promises";
import { vi } from "vite-plus/test";

vi.useFakeTimers({ toFake: ["Date"] });

declare const scheduler: { wait(ms: number): Promise<void> };
const record: number[] = [];

export async function arrowPoll() {
  while (record.length === 0) {
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
}

export async function functionPoll() {
  do {
    await new Promise(function (resolve) {
      setTimeout(() => resolve(undefined), 1);
    });
  } while (record.length === 0);
}

export async function boundPoll() {
  while (record.length === 0) {
    await new Promise((resolve) => setTimeout(resolve.bind(null, undefined), 1));
    await new Promise((resolve) => setTimeout(() => resolve.call(null, undefined), 1));
  }
}

export async function importedPoll() {
  for (let tries = 0; record.length === 0; tries += 1) {
    await delay(1);
  }
  for (const _ of record) {
    await timers.setTimeout(1);
  }
}

export async function schedulerPoll(byKey: Record<string, number>) {
  for (const _ in byKey) {
    await scheduler.wait(1);
    await nodeScheduler.wait(1);
    await timers.scheduler.wait(1);
  }
}
`;

describe("Test lint rules", { timeout: 30_000 }, () => {
  const pollProbe = probes.probe("poll.test-support.ts", loopedSleeps);

  it("reject awaiting a timer in a loop in test code, in a helper and under faked Date, and say what to await", () => {
    const found = sleeps(pollProbe);

    // Each looped form's line in the probe.
    const lines = loopedSleeps
      .split("\n")
      .flatMap((line, index) => (line.trimStart().startsWith("await ") ? [index + 1] : []));
    expect(found.map(line)).toEqual(lines);
    expect(lines).toHaveLength(9);
    expect(found.map(text).join()).toContain("promise");
  });

  const outsideTestsProbe = probes.probe("retry.ts", loopedSleeps);

  it("accept a timer in a loop outside test code: a retry backs off on a timer", () => {
    expect(sleeps(outsideTestsProbe)).toEqual([]);
  });

  const singleSleepProbe = probes.probe(
    "single.test.ts",
    `export async function settle() {\n  await new Promise((resolve) => setTimeout(resolve, 1));\n}\n`,
  );

  it("accept a single timer outside a loop", () => {
    expect(sleeps(singleSleepProbe)).toEqual([]);
  });

  const signalProbe = probes.probe(
    "signal.test.ts",
    `const arrivals: Promise<void>[] = [];\n\nexport async function drain() {\n  while (arrivals.length > 0) {\n    await arrivals.shift();\n    await new Promise<void>((resolve) => queueMicrotask(resolve));\n  }\n}\n`,
  );

  it("accept a loop that awaits a real promise", () => {
    expect(sleeps(signalProbe)).toEqual([]);
  });

  const mockProbe = probes.probe("mocks.test.ts", mocks);

  const sharedSupportProbe = probes.probeAt(
    `src/test-support/mocks-lint-probe-${process.pid}.ts`,
    mocks,
  );

  it("reject a mock of anything but a listed boundary module, in tests and shared test support, and say where a boundary is listed", () => {
    for (const file of [mockProbe, sharedSupportProbe]) {
      const found = internalMocks(file);
      expect(found.map(line)).toEqual(markedLines(mocks));
      expect(found.map(text).join()).toContain("vite.config.ts");
    }
    expect(markedLines(mocks)).toHaveLength(4);
  });

  const mockingTests = [
    "src/server/message-media.workers.test.ts",
    "src/server/organization-setup.workers.test.ts",
  ].map((file) => probes.existing(file));

  it("accept the tests' own mocks of the boundary modules", () => {
    expect(internalMocks(...mockingTests)).toEqual([]);
  });

  const eventProbe = probes.probe(
    "event.test.ts",
    `import { EventEmitter } from "node:events";\n\nconst source = new EventEmitter();\n\nexport async function readies(count: number) {\n  for (let seen = 0; seen < count; seen += 1) {\n    await new Promise<void>((resolve) =>\n      source.once("ready", () => {\n        setTimeout(() => source.removeAllListeners(), 100);\n        resolve();\n      }),\n    );\n  }\n}\n`,
  );

  it("accept a loop that awaits an event whose handler starts an unrelated timer", () => {
    expect(sleeps(eventProbe)).toEqual([]);
  });

  const specProbe = probes.probeAt(`tests/e2e/goto-lint-probe-${process.pid}.ts`, gotos);

  it("reject a browser spec's goto, and point to visit", () => {
    const found = bareGotos(specProbe);
    expect(found.map(line)).toEqual(markedLines(gotos));
    expect(markedLines(gotos)).toHaveLength(3);
    expect(found.map(text).join()).toContain("visit");
  });

  const unitGotoProbe = probes.probe("goto.test.ts", gotos);

  it("accept a goto outside the browser suite", () => {
    expect(bareGotos(unitGotoProbe)).toEqual([]);
  });
});
