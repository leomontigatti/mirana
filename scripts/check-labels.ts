import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

// Every label the automation names is a label the repo has: the shared set
// plus this project's extras, as the shared `labels/sync.py --names` prints
// them (~/.agents/workflow/labels/README.md).
//
// Labels are matched as exact strings. A typo in an `--add-label` does not
// fail anything until the command that needs it: GitHub refuses the edit, or a
// filter on the label quietly matches nothing. This check moves that failure
// to CI.
//
// It reads the forms the repo actually uses rather than grepping for every
// name, because `bug` and `chore` are English words all over the prose. A bare
// label string in TypeScript that no form below matches is not seen; keep label
// names in a prefixed family or behind a `--label` flag and it will be. In
// markdown only the code, fenced or backticked, is read, for the reason
// `keepOnlyMarkdownCode` gives. A value is one shell word, so `--label
// "bug, chore"` (a space after the comma, which `gh` does not accept either) is
// read as no label at all rather than as two.

const scanned: { directory: string; keeps: RegExp }[] = [
  { directory: ".github/workflows", keeps: /\.ya?ml$/ },
  { directory: "scripts", keeps: /\.(ts|mts|mjs|sh)$/ },
  // The contract files the shared skills read their label commands from
  // (docs/agents/issue-tracker.md § Labels).
  { directory: "docs/agents", keeps: /\.md$/ },
];

// The shared workflow's checkout: `~/.agents/workflow` on a machine, the copy
// CI checks out at review-record's pin (`AGENT_WORKFLOW_DIR`) in CI.
const syncScript = path.join(
  process.env.AGENT_WORKFLOW_DIR ?? path.join(homedir(), ".agents/workflow"),
  "labels/sync.py",
);

function readKnownLabels(rootDirectory: string): string[] {
  // Without `GH_REPO` the script reads the extras from this checkout, not from
  // a repo's default branch over the network.
  const { GH_REPO: _ignored, ...env } = process.env;

  return execFileSync("python3", ["-I", syncScript, "--names"], {
    cwd: rootDirectory,
    encoding: "utf8",
    env,
  })
    .split("\n")
    .filter(Boolean);
}

// Fixtures in tests hold misspelled labels on purpose.
const testFilePattern = /\.test\.(ts|mts)$/;

// A label value ends on a letter or digit and is not followed by anything that
// makes it a placeholder (`priority:<p>`), a family (`priority:*`) or longer.
const labelValue = String.raw`[A-Za-z0-9](?:[\w:,-]*[A-Za-z0-9])?(?![\w:<*,-])`;

const referencePatterns: RegExp[] = [
  // `--label needs-triage`, `--add-label "priority:next"`, `--label=bug,chore`,
  // and the argv form a script passes to `gh`, where the flag and its value are
  // separate strings, often on separate lines.
  new RegExp(String.raw`--(?:add-|remove-)?label["']?(?:\s*,\s*|=|\s+)["']?(${labelValue})`, "dg"),
  // Workflow trigger conditions.
  new RegExp(String.raw`label\.name\s*===?\s*["'](${labelValue})["']`, "dg"),
  // jq equality. `\0` is the start of a code span in markdown (`keepOnlyMarkdownCode`).
  new RegExp(String.raw`(?:^|[\s(\0])\.\s*==\s*"(${labelValue})"`, "dg"),
  // A prefixed family name is never prose, so it counts wherever it appears.
  new RegExp(String.raw`\b((?:priority|source):${labelValue})`, "dg"),
];

type LabelReference = {
  filePath: string;
  label: string;
  lineNumber: number;
};

/**
 * Blank everything a markdown file says in prose, keeping its code (fenced
 * blocks and inline spans) where it stands.
 *
 * Prose is not a command line, and the flag patterns above cannot tell the two
 * apart: "pass `--label` when you need it" written without the backticks reads
 * as the label `when`, and CI then fails a doc edit over a word in a sentence.
 * Inside a code span the same text is a command, so the backtick the docs
 * already put around every label name and every `gh` line is the signal. Blanks
 * are one character each, so offsets and line numbers still line up, and they
 * are not whitespace, so a flag at the end of one code span is never read
 * together with the first word of the next.
 */
function keepOnlyMarkdownCode(contents: string): string {
  const blank = (length: number) => "\0".repeat(length);
  let insideFence = false;

  return contents
    .split("\n")
    .map((line) => {
      if (/^\s*(```|~~~)/.test(line)) {
        insideFence = !insideFence;
        return blank(line.length);
      }
      if (insideFence) {
        return line;
      }

      let kept = "";
      let index = 0;

      while (index < line.length) {
        const open = line.indexOf("`", index);
        const close = open === -1 ? -1 : line.indexOf("`", open + 1);

        if (close === -1) {
          return kept + blank(line.length - index);
        }
        // The backticks themselves are blanked with the prose around them.
        kept += `${blank(open - index + 1)}${line.slice(open + 1, close)}${blank(1)}`;
        index = close + 1;
      }

      return kept;
    })
    .join("\n");
}

export function findLabelReferencesInSource(input: {
  contents: string;
  filePath: string;
}): LabelReference[] {
  const byOffset = new Map<number, string>();
  const searched = input.filePath.endsWith(".md")
    ? keepOnlyMarkdownCode(input.contents)
    : input.contents;

  for (const pattern of referencePatterns) {
    for (const match of searched.matchAll(pattern)) {
      let offset = match.indices?.[1]?.[0] ?? 0;

      for (const label of (match[1] ?? "").split(",")) {
        if (label) {
          byOffset.set(offset, label);
        }
        offset += label.length + 1;
      }
    }
  }

  return [...byOffset]
    .sort(([a], [b]) => a - b)
    .map(([offset, label]) => ({
      filePath: input.filePath,
      label,
      lineNumber: searched.slice(0, offset).split("\n").length,
    }));
}

function readScannedFiles(rootDirectory: string): { contents: string; filePath: string }[] {
  return scanned.flatMap(({ directory, keeps }) =>
    readdirSync(path.join(rootDirectory, directory), { recursive: true })
      .map(String)
      .filter(
        (relativePath) =>
          !relativePath.split(path.sep).includes("node_modules") &&
          keeps.test(relativePath) &&
          !testFilePattern.test(relativePath),
      )
      .map((relativePath) => {
        const filePath = path.join(directory, relativePath);
        return { contents: readFileSync(path.join(rootDirectory, filePath), "utf8"), filePath };
      }),
  );
}

export function checkLabels(
  options: {
    files?: { contents: string; filePath: string }[];
    known?: string[];
    rootDirectory?: string;
  } = {},
): LabelReference[] {
  const rootDirectory = options.rootDirectory ?? process.cwd();
  const known = new Set(options.known ?? readKnownLabels(rootDirectory));
  const files = options.files ?? readScannedFiles(rootDirectory);

  return files
    .flatMap(findLabelReferencesInSource)
    .filter((reference) => !known.has(reference.label));
}

function runLabelsCheck(): void {
  const violations = checkLabels();

  if (violations.length === 0) {
    return;
  }

  throw new Error(
    [
      "Labels referenced but not in the shared set or .github/labels.json:",
      ...violations.map(
        (violation) => `- ${violation.filePath}:${violation.lineNumber} ${violation.label}`,
      ),
      "",
      "Fix the spelling, or add the label to .github/labels.json as an extra and sync it",
      "(~/.agents/workflow/labels/README.md § Syncing a repo).",
    ].join("\n"),
  );
}

if (fileURLToPath(import.meta.url) === path.resolve(process.argv[1] ?? "")) {
  try {
    runLabelsCheck();
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(message);
    process.exitCode = 1;
  }
}
