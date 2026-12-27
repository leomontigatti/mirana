import { spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, rmSync, rmdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { expect } from "vite-plus/test";
import { z } from "zod";

import { isLintProbe } from "../../scripts/source-files.ts";

// Lint rules are tested through `vp lint` itself, so the rule, its message and
// its file overrides are all exercised. A type-aware run costs about 2 s however
// few files it reads, so a test file makes one: it declares its probes while it
// is collected, and the first `lint()` lints them all together.
//
// A probe that breaks a rule cannot be committed (it would fail every lint run),
// and `--no-ignore` does not lift the config's own ignore patterns. So the probes
// are written under `tests/lint/` for that one run, and removed straight after.
// A probe of an override that names a folder is written in that folder instead,
// named with `lint-probe` so the tree scans skip it (`isLintProbe`).

const root = fileURLToPath(new URL("../..", import.meta.url));

const diagnosticSchema = z.object({
  code: z.string(),
  message: z.string(),
  help: z.string().optional(),
  filename: z.string(),
  /** Where the finding is, its 1-based line first. */
  labels: z.array(z.object({ span: z.object({ line: z.number() }) })),
});

export type Diagnostic = z.infer<typeof diagnosticSchema>;

const reportSchema = z.object({
  diagnostics: z.array(diagnosticSchema),
  number_of_files: z.number(),
});

// Oxlint puts a rule's custom message in `help`, beside its generic `message`.
export const text = (d: Diagnostic) => `${d.message} ${d.help ?? ""}`;

// A folder the project does not have is made for its probe, and goes with it.
function removeIfEmpty(folder: string) {
  if (readdirSync(folder).length === 0) rmdirSync(folder);
}

export function lintProbes(name: string) {
  const probeDir = path.join("tests", "lint", `.probes-${name}-${process.pid}`);
  const probes = new Map<string, string>();
  const committed: string[] = [];
  let diagnostics: Diagnostic[] | undefined;

  // A file declared after the run is never linted, so a test of it would pass on nothing.
  function refuseLate(file: string) {
    if (diagnostics) throw new Error(`Declare ${file} at collection time, outside the test.`);
  }

  function declare(file: string, source: string): string {
    refuseLate(file);
    probes.set(file, source);
    return file;
  }

  function lintEverything() {
    const created: string[] = [];
    try {
      for (const [file, source] of probes) {
        mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
        // A probe never replaces a file: `wx` fails on a path that holds one.
        writeFileSync(path.join(root, file), source, { flag: "wx" });
        created.push(file);
      }
      return runLint([...probes.keys(), ...committed]);
    } finally {
      for (const file of created) {
        rmSync(path.join(root, file), { force: true });
        removeIfEmpty(path.join(root, path.dirname(file)));
      }
    }
  }

  return {
    /** Declares a file holding `source`, at collection time, and returns its path. */
    probe: (file: string, source: string): string => {
      return declare(path.join(probeDir, file), source);
    },
    /** Declares a file holding `source` at `file`, a path of the repository no file holds. */
    probeAt: (file: string, source: string): string => {
      // The tree scans skip a probe by its name (`isLintProbe`), but list the
      // repository root's own files without that skip: a probe sits in a folder.
      if (!isLintProbe(path.basename(file)) || path.dirname(path.normalize(file)) === ".") {
        throw new Error(
          `A placed probe sits in a folder and its name carries "lint-probe", or a tree scan reads it: ${file}`,
        );
      }
      return declare(path.normalize(file), source);
    },
    /** Declares a file of the repository for the same run. */
    existing: (file: string): string => {
      refuseLate(file);
      committed.push(file);
      return file;
    },
    /** The findings on `files`, from the one run over everything declared. */
    lint: (...files: string[]): Diagnostic[] => {
      diagnostics ??= lintEverything();
      return diagnostics.filter((d) => files.includes(d.filename));
    },
  };
}

function runLint(files: string[]): Diagnostic[] {
  const result = spawnSync("node_modules/.bin/vp", ["lint", "--format", "json", ...files], {
    cwd: root,
    encoding: "utf8",
    // `vp` fails to start on an inherited non-TTY stdin; a pipe is fine.
    stdio: ["pipe", "pipe", "pipe"],
  });
  const report = reportSchema.parse(JSON.parse(result.stdout.slice(result.stdout.indexOf("{"))));
  // Guards the test itself: zero files linted would read as zero findings.
  expect(report.number_of_files).toBe(files.length);
  return report.diagnostics;
}
