import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, openSync, readFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

import { listeningPids, planStop, workingDirectory } from "./dev-stop.ts";
import { git } from "./worktree-port.ts";

// Starts this worktree's dev server (`pnpm dev`) in its own session, so it
// outlives the shell that started it: an agent's background command is killed
// at the harness's time limit, and a server started inside it died with it.
// Output goes to `.cloudflare/dev.log`. Returns once the URL answers.
//
// Usage: pnpm dev:start. Exit 0 when the server answers, this worktree's
// server already running included; 1 when the port is held from outside this
// worktree, or the server exits or stays silent before answering. `pnpm
// dev:stop` stops it.

const WAIT_MS = 120_000;
const POLL_MS = 500;
const KILL_GRACE_MS = 5000;
const LOG = path.join(".cloudflare", "dev.log");

type Outcome = "up" | "exited" | "timeout";

export async function waitForServer(input: {
  answers: () => Promise<boolean>;
  exited: () => boolean;
  timeoutMs: number;
  intervalMs: number;
}): Promise<Outcome> {
  const deadline = Date.now() + input.timeoutMs;
  while (Date.now() < deadline) {
    if (await input.answers()) return "up";
    if (input.exited()) return "exited";
    await delay(input.intervalMs);
  }
  return "timeout";
}

async function answers(url: string): Promise<boolean> {
  try {
    await fetch(url, { signal: AbortSignal.timeout(5000) });
    return true;
  } catch {
    return false;
  }
}

/** Signals the process group; false when no process is left in it (ESRCH). */
function signalGroup(group: number, signal: NodeJS.Signals | 0): boolean {
  try {
    process.kill(group, signal);
    return true;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ESRCH") return false;
    throw error;
  }
}

function logTail(file: string): string {
  return readFileSync(file, "utf8").split("\n").slice(-30).join("\n");
}

async function main() {
  const root = git(["rev-parse", "--show-toplevel"]);
  // `--print` writes the worktree's port first when none is written yet.
  const url = execFileSync(
    process.execPath,
    ["--import", "tsx", path.join(root, "scripts/worktree-port.ts"), "--print"],
    { cwd: root, encoding: "utf8" },
  ).trim();
  const port = Number(new URL(url).port);

  const { stop, foreign } = planStop({
    root,
    listeners: listeningPids(port).map((pid) => ({ pid, cwd: workingDirectory(pid) })),
  });
  if (foreign.length > 0) {
    for (const listener of foreign) {
      console.error(
        `port ${port} is held by pid ${listener.pid} outside this worktree (${listener.cwd ?? "unknown directory"})`,
      );
    }
    process.exitCode = 1;
    return;
  }
  if (stop.length > 0) {
    // Listening is not answering: a server still starting, or a stalled one.
    const running = await waitForServer({
      answers: () => answers(url),
      exited: () => false,
      timeoutMs: WAIT_MS,
      intervalMs: POLL_MS,
    });
    if (running === "up") console.log(`already running: ${url} (pid ${stop.join(", ")})`);
    else {
      console.error(
        `pid ${stop.join(", ")} listens on ${port} but ${url} did not answer within ${WAIT_MS / 1000} s; pnpm dev:stop stops it`,
      );
      process.exitCode = 1;
    }
    return;
  }

  const log = path.join(root, LOG);
  mkdirSync(path.dirname(log), { recursive: true });
  const output = openSync(log, "w");
  // `detached` makes the child a session leader (setsid), out of the caller's
  // process group, so the signal that ends the caller's shell misses it.
  const child = spawn("pnpm", ["dev"], {
    cwd: root,
    detached: true,
    stdio: ["ignore", output, output],
  });
  let exited = false;
  child.on("exit", () => (exited = true));
  child.unref();

  const outcome = await waitForServer({
    answers: () => answers(url),
    exited: () => exited,
    timeoutMs: WAIT_MS,
    intervalMs: POLL_MS,
  });
  if (outcome === "up") {
    console.log(`dev server: ${url} (pid ${child.pid}, log ${LOG}; pnpm dev:stop stops it)`);
    return;
  }
  if (outcome === "timeout" && child.pid !== undefined) {
    // A server that never bound the port is out of `pnpm dev:stop`'s reach,
    // which finds it by port: end the whole group it started here, by force
    // when a stalled startup also stalls its shutdown.
    const group = -child.pid;
    signalGroup(group, "SIGTERM");
    const stopped = await waitForServer({
      answers: async () => !signalGroup(group, 0),
      exited: () => false,
      timeoutMs: KILL_GRACE_MS,
      intervalMs: 100,
    });
    if (stopped === "timeout") signalGroup(group, "SIGKILL");
  }
  console.error(
    outcome === "exited"
      ? `the dev server exited before answering; ${LOG}:`
      : `${url} did not answer within ${WAIT_MS / 1000} s, so the server was stopped; ${LOG}:`,
  );
  console.error(logTail(log));
  process.exitCode = 1;
}

if (fileURLToPath(import.meta.url) === path.resolve(process.argv[1] ?? "")) {
  await main();
}
