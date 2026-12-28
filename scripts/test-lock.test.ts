import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";

const script = fileURLToPath(new URL("./test-lock.sh", import.meta.url));
const PLENTY_KB = 8_000_000;
const SCARCE_KB = 1_000_000;

let directory = "";
let meminfo = "";

const setAvailable = (kb: number) =>
  writeFileSync(meminfo, `MemTotal: 16000000 kB\nMemAvailable: ${kb} kB\n`);

/** Runs a command under a throwaway lock and a made-up memory reading, never the machine's own. */
function locked(command: string[], env: Record<string, string> = {}) {
  const child = spawn("sh", [script, ...command], {
    // Only these: the suite itself runs under the lock, and in CI, and both mark the environment.
    env: {
      PATH: process.env.PATH ?? "",
      TEST_LOCK_FILE: path.join(directory, "lock"),
      TEST_LOCK_MEMINFO: meminfo,
      TEST_LOCK_WAIT_SECONDS: "10",
      ...env,
    },
  });
  let output = "";
  const read = (chunk: Buffer) => (output += chunk.toString());
  child.stdout.on("data", read);
  child.stderr.on("data", read);
  const ended = new Promise<number | null>((resolve) => {
    child.on("close", resolve);
  });
  return {
    ended,
    output: () => output,
    says: (text: string | RegExp) => expect.poll(() => output, { timeout: 8000 }).toMatch(text),
    /** Ends a command that reads its input. */
    finish: () => child.stdin.end(),
  };
}

/** A run that holds the lock until `finish`. */
async function holdLock() {
  const holder = locked(["sh", "-c", "echo holding; cat"]);
  await holder.says("holding");
  return holder;
}

beforeEach(() => {
  directory = mkdtempSync(path.join(tmpdir(), "test-lock-"));
  meminfo = path.join(directory, "meminfo");
  setAvailable(PLENTY_KB);
});
afterEach(() => rmSync(directory, { recursive: true, force: true }));

describe("test-lock.sh", { timeout: 20_000 }, () => {
  it("queues a command behind the run that holds the lock, and says so", async () => {
    const holder = await holdLock();
    const second = locked(["echo", "built"]);
    await second.says(/waiting up to 10s for it/);
    expect(second.output()).not.toContain("built");

    holder.finish();
    expect(await second.ended).toBe(0);
    expect(second.output()).toContain("built");
  });

  it("runs a locked command inside a locked one, and passes its exit code on", async () => {
    const outer = locked(["sh", script, "sh", "-c", "echo built; exit 3"], {
      TEST_LOCK_WAIT_SECONDS: "1",
    });
    expect(await outer.ended).toBe(3);
    expect(outer.output()).toBe("built\n");
  });

  it("queues what an ended locked run left behind", async () => {
    const ended = locked(["printenv", "STACK_LOCK_HELD"]);
    expect(await ended.ended).toBe(0);
    const holder = await holdLock();

    const leftover = locked(["echo", "built"], {
      STACK_LOCK_HELD: ended.output().trim(),
      TEST_LOCK_WAIT_SECONDS: "1",
    });
    expect(await leftover.ended).toBe(75);
    expect(leftover.output()).not.toContain("built");

    holder.finish();
    await holder.ended;
  });

  it("holds the command until memory frees up, and says what it waits for", async () => {
    setAvailable(SCARCE_KB);
    const run = locked(["echo", "built"]);
    await run.says(/memory/);
    expect(run.output()).not.toContain("built");

    setAvailable(PLENTY_KB);
    expect(await run.ended).toBe(0);
    expect(run.output()).toContain("built");
  });

  it("gives up without running the command when memory stays short past the limit", async () => {
    setAvailable(SCARCE_KB);
    const run = locked(["echo", "built"], { TEST_LOCK_WAIT_SECONDS: "1" });
    expect(await run.ended).toBe(75);
    expect(run.output()).not.toContain("built");
  });

  it("waits for neither the lock nor memory in CI", async () => {
    const holder = await holdLock();
    setAvailable(SCARCE_KB);
    const run = locked(["echo", "built"], { CI: "true", TEST_LOCK_WAIT_SECONDS: "1" });
    expect(await run.ended).toBe(0);
    expect(run.output()).toBe("built\n");

    holder.finish();
    await holder.ended;
  });
});
