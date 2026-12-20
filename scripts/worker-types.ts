import { execFileSync } from "node:child_process";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

// `worker-configuration.d.ts`: the Workers runtime types for the compatibility date
// and flags in `cloudflare.config.ts`, from `cf workers types`, without the `Env` it
// infers from the bindings. The app declares its own (`WorkerEnv` in
// `src/server/caller.ts`), which the inferred one contradicts: its own Durable
// Object binding comes out untyped, and every secret required. `pnpm types:generate`
// writes the file; `pnpm check:worker-types` (`--check`) fails when it is stale.

export const TYPES_FILE = "worker-configuration.d.ts";
const GENERATED = ".cloudflare/types/index.d.ts";
const RUNTIME_MARKER = "// Runtime types generated";

/** The runtime part of what `cf workers types` writes, under the header the committed file keeps. */
export function runtimeTypesOf(generated: string): string {
  const start = generated.indexOf(`\n${RUNTIME_MARKER}`);
  if (start === -1) {
    throw new Error(`${GENERATED} has no "${RUNTIME_MARKER}" line: did cf change its output?`);
  }
  return `/* eslint-disable */\n${generated.slice(start + 1)}`;
}

function generate(root: string): string {
  // From scratch: a file left by the Vite plugin or an earlier run, with a matching
  // header, could otherwise be kept as it is.
  rmSync(path.join(root, GENERATED), { force: true });
  execFileSync(path.join(root, "node_modules/.bin/cf"), ["workers", "types"], {
    cwd: root,
    stdio: ["ignore", "ignore", "inherit"],
  });
  return runtimeTypesOf(readFileSync(path.join(root, GENERATED), "utf8"));
}

function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const types = generate(root);
  const committed = path.join(root, TYPES_FILE);

  if (!process.argv.includes("--check")) {
    writeFileSync(committed, types);
    return;
  }
  if (readFileSync(committed, "utf8") !== types) {
    console.error(
      `${TYPES_FILE} is not what pnpm types:generate writes: run it and commit the result`,
    );
    process.exitCode = 1;
  }
}

if (fileURLToPath(import.meta.url) === path.resolve(process.argv[1] ?? "")) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
