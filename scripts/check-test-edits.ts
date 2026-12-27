import { execFileSync, spawnSync } from "node:child_process";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

// Tests on main only grow.
//
// A PR must not get green by deleting or weakening the tests main already has. This
// check compares what is staged (in CI, the checkout) with its merge base on
// `origin/main` and fails when a test file there is gone, holds fewer test cases
// (each row of a table written inside `it.each(…)` is one), or gained a skip, an `only`, a
// `todo`, an expected failure or a condition on whether it runs. Renames are followed, so a moved file is judged against its old
// path. What a test asserts is not read: a weakened assertion passes, which is accepted.
//
// The override is the `allow-test-edits` label on the PR, which only the owner adds; the
// workflow passes it as `ALLOW_TEST_EDITS` (docs/agents/coding-standards.md § Tests on
// main). Node's builtins only, so CI runs it with no install.

// The test files of vite.config.ts's `unit` and `workers` projects, and a browser
// suite's once there is one. Test-support helpers declare
// no test cases and are left out.
const testFilePatterns = [
  /^src\/.*\.test\.tsx?$/,
  /^scripts\/.*\.test\.ts$/,
  /^tests\/(lint|evals)\/.*\.test\.ts$/,
  /^tests\/e2e\/.*\.spec\.ts$/,
  /^tests\/e2e\/.*auth\.setup\.ts$/,
];

export const isTestFile = (file: string) => testFilePatterns.some((pattern) => pattern.test(file));

/** Modifiers that keep a test from running, or from failing, as written. */
export const weakeners = ["only", "skip", "todo", "fails", "fail", "fixme", "skipIf", "runIf"];

const roots = new Set(["it", "test", "describe", "suite"]);
const caseRoots = new Set(["it", "test"]);
// What may follow a root in a test declaration: `test.describe.serial.only(`,
// `it.concurrent.each(table)(`. Anything else, `test.step(` or `test.beforeEach(`,
// ends the chain and counts as nothing.
const chainMembers = new Set([
  ...weakeners,
  "concurrent",
  "sequential",
  "shuffle",
  "each",
  "for",
  "describe",
  "serial",
  "parallel",
]);
// Members that take arguments of their own before the declaration's call.
const tableMembers = new Set(["each", "for"]);
const calledMembers = new Set(["skipIf", "runIf", ...tableMembers]);

type Token = { kind: "name" | "value" | "punct"; text: string };

const keywordsBeforeRegex = new Set([
  "return",
  "typeof",
  "case",
  "do",
  "else",
  "in",
  "instanceof",
  "new",
  "void",
  "delete",
  "throw",
  "yield",
  "await",
  "of",
]);
const templateStart = "`";
const templateEnd = "`end";

const quotes = new Set(["'", '"']);

// The names and brackets of a TypeScript source, reading past comments, strings,
// template text and regular expressions, so a test's name or a comment never counts.
class Lexer {
  readonly tokens: Token[] = [];
  private index = 0;
  private depth = 0;
  // For each open `${`, the brace depth outside it, so its closing brace resumes the template.
  private readonly templateDepths: number[] = [];

  private readonly rules: { matches: (char: string, next: string) => boolean; read: () => void }[] =
    [
      { matches: (char) => /\s/.test(char), read: () => (this.index += 1) },
      { matches: (char, next) => char === "/" && next === "/", read: () => this.skipPast("\n", 0) },
      { matches: (char, next) => char === "/" && next === "*", read: () => this.skipPast("*/", 2) },
      { matches: (char) => quotes.has(char), read: () => this.readString() },
      { matches: (char) => char === templateStart, read: () => this.openTemplate() },
      { matches: (char) => char === "/" && this.regexAllowed(), read: () => this.readRegex() },
      { matches: (char) => /[A-Za-z_$]/.test(char), read: () => this.readName() },
      { matches: (char) => /\d/.test(char), read: () => this.readNumber() },
      { matches: (char, next) => ["?.", "=>"].includes(char + next), read: () => this.readPair() },
      { matches: () => true, read: () => this.readPunct() },
    ];

  private readonly source: string;

  constructor(source: string) {
    this.source = source;
  }

  run(): Token[] {
    while (this.index < this.source.length) {
      const char = this.at(0);
      const next = this.at(1);
      this.rules.find((rule) => rule.matches(char, next))?.read();
    }
    return this.tokens;
  }

  private at(offset: number): string {
    return this.source[this.index + offset] ?? "";
  }

  private skipPast(end: string, from: number): void {
    const found = this.source.indexOf(end, this.index + from);
    this.index = found === -1 ? this.source.length : found + (end === "\n" ? 0 : end.length);
  }

  private regexAllowed(): boolean {
    const last = this.tokens.at(-1);
    if (!last) return true;
    if (last.kind === "name") return keywordsBeforeRegex.has(last.text);
    // After `<` a slash closes a JSX tag, `</div>`, rather than opening a regex.
    return last.kind === "punct" && ![")", "]", "}", "<", templateEnd].includes(last.text);
  }

  private readString(): void {
    const quote = this.at(0);
    this.index += 1;
    while (this.index < this.source.length && this.at(0) !== quote && this.at(0) !== "\n") {
      this.index += this.at(0) === "\\" ? 2 : 1;
    }
    this.index += 1;
    this.tokens.push({ kind: "value", text: "string" });
  }

  private openTemplate(): void {
    this.index += 1;
    this.tokens.push({ kind: "punct", text: templateStart });
    this.readTemplate();
  }

  // Template text up to its end or its next `${`.
  private readTemplate(): void {
    while (this.index < this.source.length) {
      const char = this.at(0);
      if (char === "\\") {
        this.index += 2;
        continue;
      }
      if (char === templateStart) {
        this.index += 1;
        this.tokens.push({ kind: "punct", text: templateEnd });
        return;
      }
      if (char === "$" && this.at(1) === "{") {
        this.index += 2;
        this.templateDepths.push(this.depth);
        this.depth += 1;
        return;
      }
      this.index += 1;
    }
  }

  private readRegex(): void {
    this.index += 1;
    let inClass = false;
    while (this.index < this.source.length && this.at(0) !== "\n") {
      const char = this.at(0);
      if (char === "/" && !inClass) break;
      if (char === "[" || char === "]") inClass = char === "[";
      this.index += char === "\\" ? 2 : 1;
    }
    this.index += 1;
    this.readWhile(/[a-z]/i);
    this.tokens.push({ kind: "value", text: "regex" });
  }

  private readWhile(pattern: RegExp): string {
    const start = this.index;
    while (pattern.test(this.at(0))) this.index += 1;
    return this.source.slice(start, this.index);
  }

  private readName(): void {
    this.tokens.push({ kind: "name", text: this.readWhile(/[\w$]/) });
  }

  private readNumber(): void {
    this.readWhile(/[\w.]/);
    this.tokens.push({ kind: "value", text: "number" });
  }

  private readPair(): void {
    this.tokens.push({ kind: "punct", text: this.at(0) + this.at(1) });
    this.index += 2;
  }

  private readPunct(): void {
    const char = this.at(0);
    this.index += 1;
    if (char === "{") this.depth += 1;
    if (char === "}") {
      this.depth -= 1;
      if (this.templateDepths.at(-1) === this.depth) {
        this.templateDepths.pop();
        this.readTemplate();
        return;
      }
    }
    this.tokens.push({ kind: "punct", text: char });
  }
}

const closing = new Map([
  ["(", ")"],
  ["<", ">"],
  [templateStart, templateEnd],
]);

// The index after the bracketed group, type arguments or template at `at`, or `at`
// when there is none.
function skipGroup(texts: string[], at: number): number {
  const open = texts[at] ?? "";
  const close = closing.get(open);
  if (!close) return at;
  let nesting = 0;
  let index = at;
  do {
    if (texts[index] === open) nesting += 1;
    if (texts[index] === close) nesting -= 1;
    index += 1;
  } while (nesting > 0 && index < texts.length);
  return index;
}

export type TestCount = {
  cases: number;
  /** For each table written as an array inside `each(…)` or `for(…)`, its rows after the first. */
  tableCases: number[];
  /** The tables given by name or as a template, whose rows are not counted. */
  uncountedTables: number;
  weakeners: Record<string, number>;
};

const nestingSteps = new Map([
  ...["(", "[", "{"].map((open): [string, number] => [open, 1]),
  ...[")", "]", "}"].map((close): [string, number] => [close, -1]),
]);

// The array that is the argument of the call opening at `at`, as the tokens of its own
// level, each nested group left as the bracket that opens it; undefined when the table is
// anything else: a name, or a tagged template.
function tableAt(texts: string[], at: number): string[] | undefined {
  if (texts[at] !== "(" || texts[at + 1] !== "[") return undefined;
  const level: string[] = [];
  let nesting = 0;
  for (const text of texts.slice(at + 2)) {
    const outside = nesting;
    nesting += nestingSteps.get(text) ?? 0;
    if (nesting < 0) break;
    if (outside === 0) level.push(text);
  }
  return level;
}

// A row starts at the table's first token and at each one after a comma, so a trailing
// comma starts none.
const rowsOf = (table: string[]) =>
  table.filter((text, index) => text !== "," && (index === 0 || table[index - 1] === ",")).length;

// The names `it` and `test` go by in this file, aliases such as
// `import { test as setup }` included.
function caseNames(tokens: Token[]): Set<string> {
  const names = new Set(caseRoots);
  tokens.forEach((token, index) => {
    const alias = tokens[index + 2];
    if (caseRoots.has(token.text) && tokens[index + 1]?.text === "as" && alias?.kind === "name") {
      names.add(alias.text);
    }
  });
  return names;
}

// Whether the name at `start` can open a declaration: a root, not a property.
function isRootAt(tokens: Token[], start: number, names: Set<string>): boolean {
  const root = tokens[start];
  const previous = tokens[start - 1]?.text ?? "";
  if (root?.kind !== "name" || [".", "?."].includes(previous)) return false;
  return roots.has(root.text) || names.has(root.text);
}

type Declaration = { members: string[]; table: string[] | undefined };

const skipTypes = (texts: string[], at: number) => (texts[at] === "<" ? skipGroup(texts, at) : at);

// The index after a chain member's type arguments and, when it takes some, its own.
function afterMember(texts: string[], member: string, at: number): number {
  const typed = skipTypes(texts, at);
  return calledMembers.has(member) ? skipGroup(texts, typed) : typed;
}

// The declaration chain starting at `start`: its members and its table, or undefined when
// the tokens there are no declaration call.
function declarationAt(
  tokens: Token[],
  start: number,
  names: Set<string>,
): Declaration | undefined {
  if (!isRootAt(tokens, start, names)) return undefined;
  const texts = tokens.map((token) => token.text);
  const members: string[] = [];
  let table: string[] | undefined;
  let at = start + 1;
  while (texts[at] === "." && chainMembers.has(texts[at + 1] ?? "")) {
    const member = texts[at + 1] ?? "";
    members.push(member);
    if (tableMembers.has(member)) table = tableAt(texts, skipTypes(texts, at + 2));
    at = afterMember(texts, member, at + 2);
  }
  return texts[at] === "(" ? { members, table } : undefined;
}

/** The test cases a file declares, nested ones included, and its weakeners. */
export function countTests(source: string): TestCount {
  const tokens = new Lexer(source).run();
  const names = caseNames(tokens);
  const count: TestCount = {
    cases: 0,
    tableCases: [],
    uncountedTables: 0,
    weakeners: Object.fromEntries(weakeners.map((weakener) => [weakener, 0])),
  };
  tokens.forEach((token, start) => {
    const declaration = declarationAt(tokens, start, names);
    if (!declaration) return;
    const { members, table } = declaration;
    if (names.has(token.text) && !members.includes("describe")) count.cases += 1;
    if (table) count.tableCases.push(rowsOf(table) - 1);
    else if (members.some((member) => tableMembers.has(member))) count.uncountedTables += 1;
    for (const member of members.filter((name) => name in count.weakeners)) {
      count.weakeners[member] = (count.weakeners[member] ?? 0) + 1;
    }
  });
  return count;
}

type Version = { path: string; source: string };

/** One file this branch changed: its version at the merge base and its version here. */
export type TestFileChange = { before?: Version; after?: Version };

const noTests: TestCount = { cases: 0, tableCases: [], uncountedTables: 0, weakeners: {} };

function weakenerProblems(where: string, base: TestCount, head: TestCount): string[] {
  return weakeners.flatMap((weakener) => {
    const was = base.weakeners[weakener] ?? 0;
    const is = head.weakeners[weakener] ?? 0;
    return is > was ? `${where}: adds \`.${weakener}\` (${was} on origin/main, ${is} here).` : [];
  });
}

function lostFileProblem(before: Version, after: Version | undefined): string {
  return after
    ? `${before.path}: moved to ${after.path}, which is not a test file, so its tests no longer run.`
    : `${before.path}: on origin/main, deleted here.`;
}

const sum = (numbers: number[]) => numbers.reduce((total, number) => total + number, 0);

// The cases compared: a file's declarations, and one more for each further row of a table,
// a suite's too, however many tests the suite holds.
const casesIn = ({ cases, tableCases }: TestCount) => cases + sum(tableCases);

// The cases that may only have gone out of sight: a table on main given a name here stops
// being counted, and which one it was is not known, so it is taken to be the largest.
function casesOutOfSight(base: TestCount, head: TestCount): number {
  const named = Math.min(
    head.uncountedTables - base.uncountedTables,
    base.tableCases.length - head.tableCases.length,
  );
  return sum(base.tableCases.toSorted((left, right) => right - left).slice(0, Math.max(0, named)));
}

function countProblems(before: Version | undefined, after: Version): string[] {
  const renamed = before !== undefined && before.path !== after.path;
  const where = renamed ? `${after.path} (was ${before.path})` : after.path;
  const base = before ? countTests(before.source) : noTests;
  const head = countTests(after.source);
  const fewer =
    casesIn(head) + casesOutOfSight(base, head) < casesIn(base)
      ? [`${where}: ${casesIn(base)} test cases on origin/main, ${casesIn(head)} here.`]
      : [];
  return [...fewer, ...weakenerProblems(where, base, head)];
}

function changeProblems({ before, after }: TestFileChange): string[] {
  const testBefore = before && isTestFile(before.path) ? before : undefined;
  const testAfter = after && isTestFile(after.path) ? after : undefined;
  if (testBefore && !testAfter) return [lostFileProblem(testBefore, after)];
  return testAfter ? countProblems(testBefore, testAfter) : [];
}

export function testEditProblems(changes: TestFileChange[]): string[] {
  return changes.flatMap(changeProblems);
}

const git = (args: string[]) =>
  execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });

type ChangedPath = { from?: string; to?: string };

// The paths changed between the merge base and the index, a rename as one pair, read
// from `git diff -z --name-status`: a status, then one path, or two for a rename or copy.
function changedPaths(base: string): ChangedPath[] {
  const fields = git(["diff", "--cached", "-M", "--name-status", "-z", base]).split("\0");
  const changes: ChangedPath[] = [];
  let index = 0;
  while (index < fields.length - 1) {
    const status = fields[index]?.[0];
    const first = fields[index + 1];
    if (status === "R" || status === "C") {
      const second = fields[index + 2];
      changes.push(status === "R" ? { from: first, to: second } : { to: second });
      index += 3;
      continue;
    }
    if (status === "A") changes.push({ to: first });
    else if (status === "D") changes.push({ from: first });
    else changes.push({ from: first, to: first });
    index += 2;
  }
  return changes;
}

function stagedChanges(base: string): TestFileChange[] {
  return changedPaths(base)
    .filter(({ from, to }) => [from, to].some((file) => file !== undefined && isTestFile(file)))
    .map(({ from, to }) => ({
      before:
        from === undefined ? undefined : { path: from, source: git(["show", `${base}:${from}`]) },
      after: to === undefined ? undefined : { path: to, source: git(["show", `:${to}`]) },
    }));
}

function main(): void {
  if (spawnSync("git", ["rev-parse", "--verify", "--quiet", "origin/main^{commit}"]).status !== 0) {
    console.error(
      "check:test-edits: origin/main is missing, so no test can be checked against it. Run `git fetch origin main` and check again.",
    );
    process.exitCode = 1;
    return;
  }
  const base = git(["merge-base", "origin/main", "HEAD"]).trim();
  const problems = testEditProblems(stagedChanges(base));
  if (problems.length === 0) return;
  const report = [
    "Tests on origin/main were removed or weakened:",
    ...problems.map((problem) => `- ${problem}`),
  ];
  if (process.env.ALLOW_TEST_EDITS === "true") {
    console.log([...report, "Allowed: the PR carries the `allow-test-edits` label."].join("\n"));
    return;
  }
  console.error(
    [
      ...report,
      "Restore them. When the change is meant, ask the owner to add the `allow-test-edits` label to the PR: an agent never adds it (docs/agents/coding-standards.md § Tests on main).",
    ].join("\n"),
  );
  process.exitCode = 1;
}

if (fileURLToPath(import.meta.url) === path.resolve(process.argv[1] ?? "")) main();
