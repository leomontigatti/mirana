import { execFileSync } from "node:child_process";
import { statSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

// Source files and the agent docs stay small enough for an agent to read whole.
//
// A file an agent can only read in slices is a file it edits half-blind, and the
// growth is gradual: each change adds a little and none is the one to split it.
// The ceiling is in estimated tokens, at about four bytes each, because that is
// the budget a read spends. Ported from en-escena, which gates the same ceiling.
//
// It reads every tracked file under `src/`, not a diff: the tree is the baseline,
// so a file over the ceiling fails whichever branch takes it there.

export const maxEstimatedTokens = 5_500;

const sourceFilePattern = /\.(ts|tsx)$/;
// Tests grow with the cases they cover, generated files are not edited, and
// `src/components/ui/` holds shadcn's own components, whose size is shadcn's.
const exemptFilePattern = /\.test\.tsx?$|\.d\.ts$|\.gen\.ts$|^src\/components\/ui\//;

// A tool result over about 20 KB comes back cut at its end, so a doc an agent
// reads at a task's start stays under it. Two docs were over when the ceiling
// landed: each is held at that size until a split takes it under, and its entry
// then goes, so the list only shrinks.
export const maxDocBytes = 20_000;
export const oversizedDocAllowance = new Map([
  ["docs/agents/style-guide.md", 48_321],
  ["docs/agents/verification.md", 48_891],
]);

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

export function isCheckedSourceFile(filePath: string): boolean {
  return (
    filePath.startsWith("src/") &&
    sourceFilePattern.test(filePath) &&
    !exemptFilePattern.test(filePath)
  );
}

export function findOversizedFiles(
  files: { byteLength: number; filePath: string }[],
): FileTokenViolation[] {
  return files
    .flatMap((file) => {
      const estimatedTokens = Math.ceil(file.byteLength / 4);
      return isCheckedSourceFile(file.filePath) && estimatedTokens > maxEstimatedTokens
        ? [{ estimatedTokens, filePath: file.filePath }]
        : [];
    })
    .sort((left, right) => right.estimatedTokens - left.estimatedTokens);
}

export function isCheckedDoc(filePath: string): boolean {
  return (
    filePath === "AGENTS.md" ||
    filePath === "GLOSSARY.md" ||
    /^docs\/agents\/[^/]+\.md$/.test(filePath)
  );
}

export function findOversizedDocs(
  files: { byteLength: number; filePath: string }[],
  allowances: ReadonlyMap<string, number> = oversizedDocAllowance,
): DocSizeReport {
  const docs = files.filter((file) => isCheckedDoc(file.filePath));
  const oversized = docs.flatMap((file) => {
    const allowedBytes = allowances.get(file.filePath) ?? maxDocBytes;
    return file.byteLength > allowedBytes ? [{ allowedBytes, ...file }] : [];
  });
  const staleAllowances = [...allowances.keys()].filter((filePath) => {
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
    .filter(Boolean);
}

function main(): void {
  const rootDirectory = process.cwd();
  const files = trackedFiles(rootDirectory)
    .filter((filePath) => isCheckedSourceFile(filePath) || isCheckedDoc(filePath))
    .map((filePath) => ({
      byteLength: statSync(path.join(rootDirectory, filePath)).size,
      filePath,
    }));
  const violations = findOversizedFiles(files);
  const docs = findOversizedDocs(files);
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
          "Allowances in scripts/check-file-tokens.ts that no longer apply:",
          ...docs.staleAllowances.map((filePath) => `- ${filePath}: remove its entry`),
        ]),
  ];

  if (report.length === 0) return;

  console.error(report.join("\n"));
  process.exitCode = 1;
}

if (fileURLToPath(import.meta.url) === path.resolve(process.argv[1] ?? "")) main();
