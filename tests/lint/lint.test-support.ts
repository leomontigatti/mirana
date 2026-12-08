import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { expect } from "vite-plus/test";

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

export interface Diagnostic {
  code: string;
  message: string;
  help?: string;
  filename: string;
  /** Where the finding is, its 1-based line first. */
  labels: { span: { line: number } }[];
}

// Oxlint puts a rule's custom message in `help`, beside its generic `message`.
export const text = (d: Diagnostic) => `${d.message} ${d.help ?? ""}`;

export function lintProbes(name: string) {
  const probeDir = path.join("tests", "lint", `.probes-${name}-${process.pid}`);
  const probes = new Map<string, string>();
  const placed = new Set<string>();
  const committed: string[] = [];
  let diagnostics: Diagnostic[] | undefined;

  function lintEverything() {
    const created: string[] = [];
    try {
      mkdirSync(path.join(root, probeDir), { recursive: true });
      for (const [file, source] of probes) {
        // A placed probe never replaces a file: `wx` fails on a path that holds one.
        writeFileSync(path.join(root, file), source, { flag: placed.has(file) ? "wx" : "w" });
        if (placed.has(file)) created.push(file);
      }
      return runLint([...probes.keys(), ...committed]);
    } finally {
      rmSync(path.join(root, probeDir), { recursive: true, force: true });
      for (const file of created) rmSync(path.join(root, file), { force: true });
    }
  }

  return {
    /** Declares a file holding `source`, at collection time, and returns its path. */
    probe: (file: string, source: string): string => {
      const relative = path.join(probeDir, file);
      probes.set(relative, source);
      return relative;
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
      probes.set(file, source);
      placed.add(file);
      return file;
    },
    /** Declares a file of the repository for the same run. */
    existing: (file: string): string => {
      // A file declared after the run is never linted, so a test of it would pass on nothing.
      if (diagnostics) throw new Error(`Declare ${file} at collection time, outside the test.`);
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
  const report = JSON.parse(result.stdout.slice(result.stdout.indexOf("{"))) as {
    diagnostics: Diagnostic[];
    number_of_files: number;
  };
  // Guards the test itself: zero files linted would read as zero findings.
  expect(report.number_of_files).toBe(files.length);
  return report.diagnostics;
}
