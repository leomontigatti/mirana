# Dependency updates

How the weekly run moves this project's npm packages. The file is shared: it comes from
[leomontigatti/stack](https://github.com/leomontigatti/stack), whose `docs/weekly-update.md`
describes the run itself, and changes only there. What is this project's own is in
[dependencies.md](dependencies.md): the packages kept for the owner, those with a PR of their own,
and any extra step. The two files together are the dependency-update doc the shared merge grant
names. Dependabot moves only the action pins (`.github/dependabot.yml`): any other bump can need an
edit beside it, which Dependabot cannot write.

Four kinds of PR come out of a run:

- **The week's PR**: every minor and patch update. The agent merges it, by the shared merge grant
  the root `AGENTS.md` names, within the limits of step 11.
- **stack's PR**: a release of stack that brings more than minor and patch versions. The owner
  merges it.
- **A package's own PR**, for those [dependencies.md](dependencies.md) § PRs of their own names.
  The owner merges it.
- **A major's PR**, one per npm package. The agent merges it when the shared merge grant allows,
  which it never does for a package § Kept for the owner covers; the owner merges the rest.

A **major** is a higher first number, or, on `0.x`, a higher second one. **Old enough** is published
at least three days ago, the window `minimumReleaseAge` (`pnpm-workspace.yaml`) sets for npm; the
run never adds a `minimumReleaseAgeExclude` entry. A version too new waits for next week.

## Shared versions

The packages stack's `versions.json` lists are shared with the sibling projects, and so are Node,
pnpm, the Vite+ overrides, and the gitleaks, actionlint and zizmor CI runs. They move only by a
release of stack, never here: `pnpm check:stack` fails on a version that differs. The weekly run
releases stack first, then moves each project to that release. A shared package that breaks only
here stays at its old version as an exception in `stack.json`, with what breaks and the issue opened
for the fix.

## Copied guides

`skills-lock.json` lists the agent guides copied from the dependencies that ship them. They are kept
as published, so every check skips them, and where one disagrees with this repository's docs, the
docs win. The `skills` CLI writes them to `.agents/skills/` and links them in `.claude/skills/`. A
copy does not follow its package: step 5 of § The week's PR copies them again. To add one:
`DISABLE_TELEMETRY=1 pnpm exec skills add ./node_modules/<package> -s <skill> -a codex -a claude-code -y`.

## What a check is

The files that decide what may merge: everything under `.github/`, `.vite-hooks/` and `scripts/`,
the `scripts` of `package.json`, `stack.json`, and the settings of the checks (`vite.config.ts`,
`playwright.config.ts`, `tsconfig.json`, `tsconfig.base.json`, `.fallowrc.json`, `.gitleaks.toml`,
`update` and `audit` in `pnpm-workspace.yaml`). The week's PR changes none of them, with three
exceptions: the stack pin in the workflows, by step 1; an exception of `stack.json` that step 2
drops; and an `update.ignoreDeps` entry that holds a package back, by step 7.

## Every PR of a run

No agent of the run calls the `implement` skill as a whole: the steps below take its place.

- **Start from `origin/main`**: `git fetch origin && git merge --ff-only origin/main`, then
  `pnpm install --frozen-lockfile`. The worktree T3 makes can start a commit behind.
- **Validate the whole tree**, since a bump reaches every suite, one command at a time (the build
  and the worker-types check write the same generated file): `pnpm check:stack`, `pnpm check`,
  `pnpm check:worker-types`, `pnpm test:unit` and `pnpm test:workers` with no paths, `pnpm build`,
  `pnpm check:dependency-audit`, `pnpm check:fallow`, `pnpm check:dupes`, and `pnpm test:e2e`, which
  may be read from the PR's `e2e` job where [validation.md](validation.md) leaves it to CI.
- **A fix is code like any other**, held to [coding-standards.md](coding-standards.md). One that
  edits or deletes a test on `main` needs the owner's label, so in the week's PR it is a reason to
  hold the package back.
- **Review** by the tier `review.py tier` prints, as the `implement` skill's step 5 says, and write
  the body with the `pr` skill.

## The week's PR

1. **Move to the newest release of stack**, when it is newer than the one the workflows pin:
   `gh release list -R leomontigatti/stack` lists them, and
   `gh api repos/leomontigatti/stack/compare/<pinned>...<release>` what changed in between. When
   that is `versions.json` alone, and no shared version moves by a major, run
   `pnpm stack:sync --to <release>` and `pnpm install`. Otherwise leave stack where it is: the
   release waits for § stack's PR. Name it in the result, or the open PR that already moves stack
   to it.
2. **Retry each exception** in `stack.json`, when there is one: remove it, sync, and run what its
   reason says broke. One that still breaks goes back, and so does one whose removal moves what it
   excepts (a package, an override, a tool) by a major: name it in the result, since that move is
   the owner's.
3. **Update the rest within each range**: `pnpm update`. It moves this project's own caret ranges
   and the transitive dependencies, and never crosses a major. The shared packages are exact, so it
   leaves them.
4. **Move this project's own exact pins**: each dependency `package.json` pins to an exact version,
   except the shared ones, those with a PR of their own and any package in `update.ignoreDeps`. Name
   the range that stays inside the major, `<package>@<major>`, or `<package>@0.<minor>` on `0.x`:
   `pnpm update <package>@<range>` resolves the newest version old enough,
   `pnpm list --depth 0 --json` prints it, and `pnpm add -E <package>@<version>` (`-D` for a dev
   dependency) writes it back exact.
5. **Regenerate what follows a package**:
   - the runtime types, with `pnpm types:generate`, when `cf` or a `@cloudflare/*` package moved:
     they follow the workerd those bring;
   - the copied guides (§ Copied guides), always, with
     `DISABLE_TELEMETRY=1 pnpm exec skills experimental_install --force --no-frozen-lockfile -a codex -a claude-code`.
     It copies every entry of `skills-lock.json` again from `node_modules`; one whose package did
     not move comes out unchanged. Read the diff of each that changed: it is instructions agents
     will follow here.
6. **Leave new skill grants denied.** When `pnpm permissions list` shows a package asking to provide
   skills that `permissions` in `pnpm-workspace.yaml` does not name, add a `skills: false` entry for
   it and name it in the PR.
7. **Validate. Fix what breaks, or hold the package back**: return it to its old version and add it
   to `update.ignoreDeps`, which `pnpm update` skips, under a comment naming what breaks and the
   issue opened for the fix. A package whose fix needs a change to a check is held back too.
   Either way, step 5 runs again. A new lint warning is no break: leave the code alone, and open one
   issue per new rule, naming its files. New means new by rule and file against `origin/main`.
   When a shared package breaks, in step 1's install or later, the release of stack step 1 moved to
   goes back whole instead: each exception step 2 dropped comes back first, with the version or file
   it held, then `pnpm stack:sync --to <the old one>`, `pnpm install` and step 5 again, the runtime
   types always. The release waits for § stack's PR like one step 1 left.
8. **Audit the whole tree**: `pnpm audit --audit-level high`. `check:dependency-audit` fails only on
   what a branch adds, and Dependabot alerts are off, so nothing else reports an advisory against a
   package already on `main`. For each one still open, name the package, its path
   (`pnpm why <package>`) and whether it reaches the Worker or only the tooling; one that reaches
   the Worker also gets an issue, if none tracks it. Adding an `overrides` or `audit.ignore` entry
   for it is the owner's.
9. **List what waits outside this PR.**
   - **Majors**: in `pnpm outdated --format json`, each package whose `latest` is a major above
     `current`. Leave out a shared one, which is stack's to move, one with a PR of its own, and one
     in `update.ignoreDeps`, which has its own issue. Any other that no open issue tracks gets an
     issue ([issue-tracker.md](issue-tracker.md)) titled `Update <package> to <version>`, linking
     its release notes.
   - **The packages with a PR of their own**: for each, the newest version old enough, by
     `pnpm view <package> time --json`. It waits when it is newer than the pinned one and no open PR
     moves it; name an open one in the result.
10. **Open the PR** titled `build(deps): update the dependencies for the week of <date>`, or none
    when `git diff --merge-base origin/main` is empty after step 9. Above `## Review`, list the
    packages that moved (from, to), the release of stack, what was held back, the skill grants
    denied, each copied guide that changed with any new or widened instruction in it, the audit's
    findings, and the majors waiting with their issues. An earlier week's PR still open is replaced:
    carry over what its review or the owner left on it, then close it with a comment linking the
    new one.
11. **Babysit and merge it** with the `babysit-pr` skill, once it meets every condition of the
    shared merge grant the root `AGENTS.md` names, and these limits: it holds only minor and patch
    updates (on `0.x`, only patch) and no package with a PR of its own, the review left no open
    finding or **ask**, and it merges clean. Read `git diff origin/main...HEAD` on the head you
    merge: a change to a check, outside the three exceptions of § What a check is, leaves the merge
    to the owner, and so does a major of any version: a dependency of `package.json`, an override in
    `pnpm-workspace.yaml`, Node or pnpm. A branch rule names only some checks, and a job it does not
    name can still fail: before merging, read on the PR's head commit that every job the workflows
    in `.github/workflows/` run on a pull request reported and passed: `ci / checks`, `ci / e2e`,
    `ci / actions-gate`, `pr-title / pr-title`, `test-edits / test-edits`, `review-record`, and any
    other. One not reported yet is still pending. In the weekly run this step is another agent
    step's, after the one that opens the PR.

## stack's PR

Once the week's PR has merged, or when there was none, for a release step 1 or 7 left waiting:

1. Branch from `origin/main`, then `pnpm stack:sync --to <release>` and `pnpm install`.
2. Read the release's notes and what changed in between, and fix what breaks here. A shared file is
   never edited here: when one breaks this project, except it in `stack.json` with its reason and an
   issue. Then run steps 5 and 6 of the week's PR, on the versions that stay.
3. Validate. When a shared version moves by a major and reaches the screen, drive the flows in
   [verification.md](verification.md) § Feature map.
4. Open the PR titled `build(deps): update stack to <release>`. Above `## Review`, list the versions
   that moved, each changed check script or workflow and what it changes, the files removed, and
   each copied guide that changed with any new or widened instruction in it. When the tree cannot
   pass, open no PR: leave an issue with what breaks and where.
5. Babysit it to ready, and leave the merge to the owner: it can change what decides a merge.

## A major's PR

One PR per npm package, after stack's and the packages' own, so a bad major reverts alone. A package
whose issue already links an open PR is skipped.

1. Branch from `origin/main`, and `pnpm add` the newest version of the new major old enough, with
   `-D` for a dev dependency and `-E` for an exact pin. When none is old enough, skip it until next
   week. Steps 5 and 6 of the week's PR apply here too.
2. Read every release's notes between the two versions against this repository. For each breaking
   change, find where the repository uses what changed, and fix it.
3. Validate. When the package reaches the screen, drive the flows in
   [verification.md](verification.md) § Feature map. A new lint warning from a lint config's major is
   the bump itself: the PR lists them by rule and file.
4. Open the PR titled `build(deps): update <package> to <version>`. Above `## Review`, a
   `## Release notes` section lists each breaking change, and where it touches this repository
   (`file:line`, and the fix) or that it does not. The body ends with `Closes #N`. When the tree
   cannot pass, open no PR: comment on the issue with what breaks and where.
5. Babysit it, and merge it when the shared merge grant allows; otherwise leave it ready for the
   owner, and say which line of the grant it fails.

## Kept for the owner

The shared merge grant lets an agent merge a major's PR, but never one that moves these by a major.
They run in production, or are the stack the projects chose, so a green tree says too little:

- **every shared version** (§ Shared versions), which moves only by a release of stack;
- **every `@cloudflare/*` package**;
- **each package [dependencies.md](dependencies.md) § Kept for the owner lists**, and each with a PR
  of its own. A package added to `package.json` that an ADR names as a stack choice joins that list
  in the same PR.
