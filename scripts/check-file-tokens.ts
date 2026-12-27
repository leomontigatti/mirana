import { execFileSync } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { isUnder, readCheckSettings, settingsPath } from "./check-settings.ts";

// Source files and the agent docs stay small enough for an agent to read whole.
//
// A file an agent can only read in slices is a file it edits half-blind, and the
// growth is gradual: each change adds a little and none is the one to split it.
// The ceiling is in estimated tokens, at about four bytes each, because that is
// the budget a read spends.
//
// It reads every tracked file under `src/`, not a diff: the tree is the baseline,
// so a file over the ceiling fails whichever branch takes it there.

export const maxEstimatedTokens = 5_500;

const sourceFilePattern = /\.(ts|tsx)$/;
// Tests grow with the cases they cover, and generated files are not edited. A project's
// own exemptions, and the docs held at an allowance, are in `scripts/checks.json`.
const exemptFilePattern = /\.test\.tsx?$|\.d\.ts$|\.gen\.ts$/;

// A tool result over about 20 KB comes back cut at its end, so a doc an agent
// reads at a task's start stays under it. One over it when the ceiling lands is held at
// that size until a split takes it under, and its allowance then goes, so the list only
// shrinks.
export const maxDocBytes = 20_000;

export type DocSizeReport = {
  oversized: DocSizeViolation[];
  staleAllowances: string[];
};

export type DocSizeViolation = {
  allowedBytes: number;
  byteLength: number;
  filePath: string;
};

export type FileTokenViolation = {
  estimatedTokens: number;
  filePath: string;
};

function isCheckedSourceFile(filePath: string, exempt: string[]): boolean {
  return (
    filePath.startsWith("src/") &&
    sourceFilePattern.test(filePath) &&
    !exemptFilePattern.test(filePath) &&
    !isUnder(filePath, exempt)
  );
}

export function findOversizedFiles(
  files: { byteLength: number; filePath: string }[],
  exempt: string[] = [],
): FileTokenViolation[] {
  return files
    .flatMap((file) => {
      const estimatedTokens = Math.ceil(file.byteLength / 4);
      return isCheckedSourceFile(file.filePath, exempt) && estimatedTokens > maxEstimatedTokens
        ? [{ estimatedTokens, filePath: file.filePath }]
        : [];
    })
    .sort((left, right) => right.estimatedTokens - left.estimatedTokens);
}

function isCheckedDoc(filePath: string): boolean {
  return (
    filePath === "AGENTS.md" ||
    filePath === "GLOSSARY.md" ||
    /^docs\/agents\/[^/]+\.md$/.test(filePath)
  );
}

export function findOversizedDocs(
  files: { byteLength: number; filePath: string }[],
  allowances: Record<string, number> = {},
): DocSizeReport {
  const docs = files.filter((file) => isCheckedDoc(file.filePath));
  const oversized = docs.flatMap((file) => {
    const allowedBytes = allowances[file.filePath] ?? maxDocBytes;
    return file.byteLength > allowedBytes ? [{ allowedBytes, ...file }] : [];
  });
  const staleAllowances = Object.keys(allowances).filter((filePath) => {
    const doc = docs.find((file) => file.filePath === filePath);
    return doc === undefined || doc.byteLength <= maxDocBytes;
  });
  return { oversized, staleAllowances };
}

function trackedFiles(rootDirectory: string): string[] {
  return execFileSync("git", ["ls-files", "-z", "src", "docs/agents", "AGENTS.md", "GLOSSARY.md"], {
    cwd: rootDirectory,
    encoding: "utf8",
  })
    .split("\0")
    .filter((filePath) => filePath !== "" && existsSync(path.join(rootDirectory, filePath)));
}

function main(): void {
  const rootDirectory = process.cwd();
  const { fileTokens } = readCheckSettings(rootDirectory);
  const files = trackedFiles(rootDirectory).map((filePath) => ({
    byteLength: statSync(path.join(rootDirectory, filePath)).size,
    filePath,
  }));
  const violations = findOversizedFiles(files, Object.keys(fileTokens.exemptSources));
  const docs = findOversizedDocs(files, fileTokens.docAllowances);
  const report = [
    ...(violations.length === 0
      ? []
      : [
          `Source files above ${maxEstimatedTokens} estimated tokens (bytes / 4):`,
          ...violations.map((v) => `- ${v.filePath}: ${v.estimatedTokens}`),
          "Split each at a clear module boundary (docs/agents/coding-standards.md).",
        ]),
    ...(docs.oversized.length === 0
      ? []
      : [
          "Agent docs above the size an agent reads whole (bytes):",
          ...docs.oversized.map((v) => `- ${v.filePath}: ${v.byteLength} > ${v.allowedBytes}`),
          "Split each by section into docs reached by a pointer; never raise an allowance.",
        ]),
    ...(docs.staleAllowances.length === 0
      ? []
      : [
          `Allowances in ${settingsPath} that no longer apply:`,
          ...docs.staleAllowances.map((filePath) => `- ${filePath}: remove its entry`),
        ]),
  ];

  if (report.length === 0) return;

  console.error(report.join("\n"));
  process.exitCode = 1;
}

if (fileURLToPath(import.meta.url) === path.resolve(process.argv[1] ?? "")) main();
