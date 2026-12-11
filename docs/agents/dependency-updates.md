# Dependency updates

The npm packages, and the tools pinned by hand in [ci.md](../operations/ci.md#pins), are bumped
by a weekly T3 scheduled task, not by Dependabot: a bump often needs an edit beside it (an override,
a skill copy, a checksum, a code fix), and Dependabot can only bump. This file
is the task's procedure; the T3 task's prompt only points here, so the procedure is reviewed like
code. Dependabot still bumps the action pins ([ci.md](../operations/ci.md#pins)).

## The scheduled task

- **Where:** T3 on the user's laptop, project `mirana`, every Wednesday at 09:00 local time. It
  runs only while the laptop and T3 are up; a missed week is caught up by the next run, since
  every run updates to the newest versions.
- **What it does:** the task is bound to no thread, so T3 starts each run in a new thread, and
  `t3.json`'s `defaultThreadEnvMode: worktree` gives that thread its own worktree and branch,
  set up by the `t3.json` setup script. That thread is the run. Its prompt in T3:

  > Update the npm dependencies by docs/agents/dependency-updates.md § The run. This run is
  > unattended: there is no user to ask, so make every call yourself.

## The run

The thread runs these in its own worktree. It does not call the `implement` skill as a whole:
there are no seams to test first, only the steps below.

0. **Start from `origin/main`**: `git fetch origin && git merge --ff-only origin/main`, then
   `pnpm install --frozen-lockfile`. The worktree T3 makes can start from a commit behind
   `origin/main`; the install brings `node_modules` level with the lockfile the merge brought in.
1. **Update within each range**: `pnpm update`. That moves every caret range and every transitive
   dependency, and never crosses a major (on `0.x`, never a minor). `minimumReleaseAge` in
   `pnpm-workspace.yaml` stays in force: a version too new is left for next week, and the run never
   adds a `minimumReleaseAgeExclude` entry.
2. **Move the exact pins**, which `pnpm update` leaves alone. For each dependency `package.json`
   pins to an exact version, newest first in the same major:
   `pnpm update <package>@<major>` resolves the newest version old enough, then
   `pnpm add -E <package>@<that version>` writes it back exact (the first command alone leaves the
   range `"<major>"`). `pnpm list --depth 0 --json` prints the version it resolved. `@playwright/test`
   is one of them; the Chromium it installs follows it. So is `@playwright/cli`, the browser CLI
   agents verify with ([verification.md](./verification.md#drive)).
3. **Move the Vite+ overrides with `vite-plus`.** When step 1 moved `vite-plus`, set `vite@*` in
   `overrides` (`pnpm-workspace.yaml`) to the alias `vite-plus` itself names
   (`pnpm view vite-plus@<version> dependencies.vite`; since 1.7.0 the core's version encodes the
   bundled Vite, `8.3.8000` for Vite `8.3.8`, not the `vite-plus` version), and `vitest@*` to the
   version `pnpm exec vp toolchain vitest` prints, then `pnpm install`. Bumped alone, the two
   Vite copies fail the type check (TS2321 in `vite.config.ts`).
   When `wrangler` moved, run `pnpm types:generate`: the runtime types follow the workerd it
   brings, and `pnpm check:worker-types` fails in CI until they are regenerated.
4. **Copy the dependency skills again**:
   `DISABLE_TELEMETRY=1 pnpm exec skills experimental_install --force --no-frozen-lockfile -a codex -a claude-code`.
   It copies every entry in `skills-lock.json` again from `node_modules`; a skill whose package
   did not move comes out unchanged ([agent-configuration.md](./agent-configuration.md#the-shared-workflow-and-what-stays-here)).
5. **Leave new skill grants denied.** When `pnpm permissions list` shows a package asking to
   provide skills that `permissions` in `pnpm-workspace.yaml` does not name, add a
   `skills: false` entry for it and name the package in the PR, so a person decides whether one of
   its skills is worth copying. The run approves no package.
6. **Move the hand pins within their major**: gitleaks, actionlint, zizmor, Node and pnpm, which
   no package manager bumps. Each moves to its newest release in the same major that is at least
   three days old, the window `minimumReleaseAge` sets for npm; a newer one waits for next week.
   The releases and their dates:
   `gh release list -R gitleaks/gitleaks --exclude-drafts --exclude-pre-releases --json tagName,publishedAt`
   and the same for `rhysd/actionlint`; `curl -s https://pypi.org/pypi/zizmor/json`, whose
   `releases` give each version's `upload_time`; `https://nodejs.org/dist/index.json`, whose
   `date` is the release day; `pnpm view pnpm time --json`. Where each value lives, and what moves
   with it, is ci.md § How to bump:
   - gitleaks and actionlint: the version and its checksum together, the checksum read from the
     release's `*_checksums.txt` for the asset `ci.yml` downloads (`linux_x64` for gitleaks,
     `linux_amd64` for actionlint).
   - zizmor: `zizmor==<version>` in `ci.yml`.
   - Node: `.nvmrc` and `engines.node` in `package.json`, the same version in both. CI reads
     `.nvmrc`, so nothing else moves.
   - pnpm: `packageManager` in `package.json`, then `pnpm install`.

   A new major of any of them is not bumped: it gets an issue, as step 10 says for a package.

7. **Validate the whole tree**, since a bump reaches every suite: `pnpm check`, `pnpm test:unit`
   and `pnpm test:workers` with no paths, then `pnpm build`, `pnpm check:dependency-audit` and
   `pnpm check:fallow`. `pnpm test:e2e` runs in CI ([validation.md](./validation.md#heavy)).
8. **Fix what breaks, or hold the package back.** A fix is code like any other, held to
   [coding-standards.md](./coding-standards.md). A hand pin the run cannot fix stays at its old
   version and is named in the PR. A package the run cannot fix goes back to its old
   version and into `updateConfig.ignoreDependencies` in `pnpm-workspace.yaml`, which `pnpm update`
   skips, with a comment above it: what breaks, and the issue the run opens for the fix. Step 2
   skips the packages listed there too.
   A new lint warning is not a break: the run leaves the code alone, so the PR stays a bump, and
   opens one issue per new rule, naming its files. Compare `pnpm lint` against `origin/main`'s, by
   rule and file: a count alone misreads the warnings already on `main` as new.
9. **Audit the whole tree**: `pnpm audit --audit-level high`. `check:dependency-audit` fails only
   on advisories a branch adds, so nothing else reports one published against a package already
   on `main`: Dependabot alerts are off. For each high or critical advisory still open, the PR's
   `## Review` names the package, its path (`pnpm why <package>`) and whether it reaches the
   Worker or only the dev tooling, and one that reaches the Worker also gets an issue. The run adds
   no `overrides` or `audit.ignore` entry for an advisory: a person decides those.
10. **List the majors waiting.** Steps 1, 2 and 6 never cross a major, so nothing else shows one.
    After them, `pnpm outdated --format json` gives each direct dependency's `current` and
    `latest`; a major is waiting when `latest` has a higher major, or, on `0.x`, a higher minor.
    A hand pin's major is the newest release step 6 read. Each one no open issue tracks yet gets
    an issue ([issue-tracker.md](./issue-tracker.md)) titled `Update <package> to <version>`,
    linking its release notes. Step 12 bumps a package's major; a hand pin's stays by hand
    (§ What stays by hand). A package in `updateConfig.ignoreDependencies` is skipped: its own
    issue tracks it.
11. **Open the PR**, or go on to step 12 without one when steps 1 to 6 changed nothing; the
    thread's last message then carries the audit's findings, the pins held back and the majors
    waiting, since there is no PR to hold them. One PR titled
    `build(deps): update the npm dependencies for the week of <date>`,
    written by the `pr` skill. Its `## Review` record lists the packages that moved (from, to),
    the hand pins that moved (from, to), the skills that changed, a new or widened instruction in
    a changed skill (it is instructions agents will follow, so it is read as such), the packages
    and pins held back, the audit's findings and the majors waiting, each with its issue. The
    review tier is the one `review.py tier` prints. Then this thread
    babysits the PR by the `babysit-pr` skill until it is ready to merge, and merges it under the
    standing merge permission in the root `AGENTS.md`. That permission covers this PR only, never
    step 12's.
12. **Bump each major in its own PR**, once step 11's PR has merged or when there is none, so
    each branches from the week's `main`. One PR per package, so a bad major reverts alone and
    never holds the week's bump. Skip a package whose issue already links an open PR. For each
    other npm package's major step 10 found:
    - Branch from `origin/main`, and `pnpm add` the newest version of the new major old enough
      for `minimumReleaseAge`, with `-D` for a dev dependency and `-E` for an exact pin. When no
      version of it is old enough yet, skip it until next week.
    - Read every release's notes between the two versions against this repo. For each breaking
      change, find where the repo uses what changed, and fix it, held to
      [coding-standards.md](./coding-standards.md).
    - Validate as step 7 says. A new lint warning from a lint config major is the bump itself: the
      PR lists the new warnings by rule and file, and opens no issue for them.
    - Review by the tier `review.py tier` prints, as `implement` step 5 says.
    - Open the PR titled `build(deps): update <package> to <version>`, written by the `pr` skill.
      Above `## Review`, a `## Release notes` section lists each breaking change, and where it
      touches this repo (`file:line`, and the fix) or that it does not. The body ends with the
      issue's closing line (`Closes #N`), which links the PR on the issue.
    - When the run cannot make the tree pass, it opens no PR: it comments on the issue with what
      breaks and where, and leaves the issue open.

    The thread babysits these PRs by the `babysit-pr` skill until each is ready, and merges none:
    each one waits for Leo, which the thread's last message says, with a line per PR on what its
    breaking changes touched.

## What stays by hand

- **A major's merge** of a direct dependency: the run opens its issue (step 10) and its PR
  (step 12), and Leo merges it, because a green tree does not show that a major is safe: its
  release notes are read against this repo ([ADR-0001](../adr/0001-stack.md)), and the PR's
  `## Release notes` is that reading. A transitive dependency's major comes with its parent's.
- **A major of a hand pin** (gitleaks, actionlint, zizmor, Node, pnpm): the run opens its issue
  (step 10), and a person bumps it, by ci.md § How to bump.
- **A package in `updateConfig.ignoreDependencies`**: its comment says what has to happen before it
  moves again, and the issue it names tracks that.
