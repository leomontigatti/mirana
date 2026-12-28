import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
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
const RUNTIME_MARKER = "// Runtime types generated";

/** The runtime part of what `cf workers types` writes, under the header the committed file keeps. */
export function runtimeTypesOf(generated: string): string {
  const start = generated.indexOf(`\n${RUNTIME_MARKER}`);
  if (start === -1) {
    throw new Error(
      `cf workers types wrote no "${RUNTIME_MARKER}" line: did cf change its output?`,
    );
  }
  return `/* eslint-disable */\n${generated.slice(start + 1)}`;
}

/** The runtime types `cf workers types` writes for the project at `root`. */
export function generateRuntimeTypes(root: string): string {
  // Not cf's default path, `.cloudflare/types/index.d.ts`: the Vite plugin writes that one
  // in every build, so a build beside this could leave it half written. A new folder also
  // holds no earlier output for cf to reuse.
  const folder = mkdtempSync(path.join(tmpdir(), "worker-types-"));
  try {
    const output = path.join(folder, "index.d.ts");
    execFileSync(
      path.join(root, "node_modules/.bin/cf"),
      ["workers", "types", "--output", output],
      { cwd: root, stdio: ["ignore", "ignore", "inherit"] },
    );
    return runtimeTypesOf(readFileSync(output, "utf8"));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const types = generateRuntimeTypes(root);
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
