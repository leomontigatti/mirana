import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import process from "node:process";

// This project's link to leomontigatti/stack, which holds the versions, scripts and CI its
// sibling projects share. The commit in use is the one the workflows pin
// (`uses: leomontigatti/stack/.github/workflows/…@<commit>`), so there is one pin to move.
//
//   node scripts/stack.mjs               bring this project to the pinned commit
//   node scripts/stack.mjs --check       fail when it differs from the pinned commit
//   node scripts/stack.mjs --to v1.2.0   move the pin to a release, then sync
//
// STACK_DIR reads a local checkout instead, to try a change before it is released. Node's
// builtins only, so CI runs it with no install.

const repository = "https://github.com/leomontigatti/stack";
const workflows = path.join(".github", "workflows");
const pin = /(leomontigatti\/stack\/[\w./-]+)@([^\s'"]+)(['"]?)( # \S+)?/g;

const workflowFiles = () =>
  readdirSync(workflows)
    .filter((file) => /\.ya?ml$/.test(file))
    .map((file) => path.join(workflows, file));

function pinnedCommit() {
  const commits = new Set(
    workflowFiles().flatMap((file) =>
      [...readFileSync(file, "utf8").matchAll(pin)].map((match) => match[2]),
    ),
  );
  const [commit] = commits;
  const loose = [...commits].find((ref) => !/^[0-9a-f]{40}$/.test(ref ?? ""));
  if (loose !== undefined) {
    throw new Error(`A workflow uses stack at ${loose}, which is no commit: pin one.`);
  }
  if (commits.size !== 1 || commit === undefined) {
    throw new Error(
      `The workflows pin ${commits.size} commits of stack, not one: run \`pnpm stack:sync --to <release>\`.`,
    );
  }
  return commit;
}

/** @param {string} release */
function releaseCommit(release) {
  const refs = execFileSync(
    "git",
    ["ls-remote", repository, `refs/tags/${release}`, `refs/tags/${release}^{}`],
    { encoding: "utf8" },
  );
  // An annotated tag lists its own object first, then the commit it names.
  const commit = refs.trim().split("\n").at(-1)?.split("\t")[0];
  if (!commit) throw new Error(`stack has no release ${release}.`);
  return commit;
}

/** @param {string} commit @param {string} release */
function movePin(commit, release) {
  for (const file of workflowFiles()) {
    const content = readFileSync(file, "utf8");
    const moved = content.replace(
      pin,
      (_, target, _ref, quote) => `${target}@${commit}${quote} # ${release}`,
    );
    if (moved !== content) writeFileSync(file, moved);
  }
}

/** @param {string} directory @param {string} commit */
function fetchCommit(directory, commit) {
  const git = (/** @type {string[]} */ ...args) =>
    execFileSync("git", ["-C", directory, ...args], { stdio: ["ignore", "ignore", "inherit"] });
  git("init", "-q");
  git("fetch", "-q", "--depth", "1", repository, commit);
  git("checkout", "-q", "FETCH_HEAD");
}

const args = process.argv.slice(2);
const to = args.indexOf("--to");
const release = to === -1 ? undefined : args.splice(to, 2)[1];
if (to !== -1 && !release) throw new Error("--to needs a release, such as v1.2.0.");
if (release && args.includes("--check")) {
  throw new Error("--check compares with the commit the workflows pin: it takes no --to.");
}
const local = process.env.STACK_DIR;
const directory = local || mkdtempSync(path.join(tmpdir(), "stack-"));
try {
  const commit = release ? releaseCommit(release) : local ? "" : pinnedCommit();
  if (!local) fetchCommit(directory, commit);
  const sync = path.join(directory, "sync.mjs");
  const { status } = spawnSync(process.execPath, [sync, ".", ...args], { stdio: "inherit" });
  // Last, so a sync that stops leaves the project whole at the release it was on.
  if (status === 0 && release) movePin(commit, release);
  process.exitCode = status ?? 1;
} finally {
  if (!local) rmSync(directory, { recursive: true, force: true });
}
