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
let groups: number[] = [];

const setAvailable = (kb: number) =>
  writeFileSync(meminfo, `MemTotal: 16000000 kB\nMemAvailable: ${kb} kB\n`);

/** Runs a command under a throwaway lock and a made-up memory reading, never the machine's own. */
function locked(command: string[], env: Record<string, string> = {}) {
  const child = spawn("sh", [script, ...command], {
    // A process group of its own, so the teardown can end the script and all it started.
    detached: true,
    // Only these: the suite itself runs under the lock, and in CI, and both mark the environment.
    env: {
      PATH: process.env.PATH ?? "",
      TEST_LOCK_FILE: path.join(directory, "lock"),
      TEST_LOCK_MEMINFO: meminfo,
      TEST_LOCK_WAIT_SECONDS: "10",
      ...env,
    },
  });
  if (child.pid !== undefined) groups.push(child.pid);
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
    /** Signals the script's own process alone, not its group. */
    signal: (name: NodeJS.Signals) => child.kill(name),
    /** Signals the script and all it started, as `timeout` does. */
    signalGroup: (name: NodeJS.Signals) =>
      child.pid !== undefined && process.kill(-child.pid, name),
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
afterEach(() => {
  for (const group of groups) {
    try {
      process.kill(-group, "SIGKILL");
    } catch {
      // Every process of the group has ended.
    }
  }
  groups = [];
  rmSync(directory, { recursive: true, force: true });
});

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

  it.each(["SIGTERM", "SIGINT"] as const)(
    "passes a %s sent to it alone on to what the command started, and keeps the lock until that ends",
    async (signal) => {
      const log = path.join(directory, "log");
      writeFileSync(log, "");
      // As `vp` does: a command that ends at once on a signal and leaves its child to clean up.
      const child = `trap 'sleep 1; echo cleaned >>"${log}"; exit' TERM INT; echo up; while :; do sleep 0.1; done`;
      const parent =
        'const { spawn } = require("node:child_process"); spawn("sh", ["-c", process.argv[1]], { stdio: "inherit" });';
      const first = locked([process.execPath, "-e", parent, child]);
      await first.says("up");
      const second = locked(["cat", log]);
      await second.says(/waiting up to/);

      first.signal(signal);
      expect(await second.ended).toBe(0);
      expect(second.output()).toContain("cleaned");
    },
  );

  it.each(["signal", "signalGroup"] as const)(
    "passes on the exit code of a command that handles a %s",
    async (send) => {
      const run = locked(["sh", "-c", "trap 'exit 4' TERM; echo up; while :; do sleep 0.01; done"]);
      await run.says("up");
      run[send]("SIGTERM");
      expect(await run.ended).toBe(4);
    },
  );

  it("frees the lock when the command ends, whatever it leaves running", async () => {
    const first = locked(["sh", "-c", "sleep 30 >/dev/null 2>&1 &"]);
    expect(await first.ended).toBe(0);
    const second = locked(["echo", "built"], { TEST_LOCK_WAIT_SECONDS: "1" });
    expect(await second.ended).toBe(0);
  });

  it.each([
    ["has no MemAvailable line", () => writeFileSync(meminfo, "MemTotal: 16000000 kB\n")],
    ["cannot be read", () => rmSync(meminfo)],
  ])("runs the command and says the memory went unchecked when meminfo %s", async (_, breakIt) => {
    breakIt();
    const run = locked(["echo", "built"]);
    expect(await run.ended).toBe(0);
    expect(run.output()).toMatch(/^test-lock: .*without the memory check\nbuilt\n$/);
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
