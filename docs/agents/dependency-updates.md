# Dependency updates

The npm packages are bumped by a weekly T3 Labs workflow, not by Dependabot: a bump often needs an
edit beside it (a skill copy, a code fix), and Dependabot can only bump. This file is the run's
procedure; the workflow only orders its steps and its agents' briefs point here, so the procedure is
reviewed like code. Dependabot still bumps the action pins ([ci.md](../operations/ci.md#pins)).

## Shared versions

The packages `versions.json` of [leomontigatti/stack](https://github.com/leomontigatti/stack) lists
are shared with the sibling projects, and so are Node, pnpm, the Vite+ overrides, and the gitleaks,
actionlint and zizmor CI runs. They move only by a release of stack, never here:
`pnpm check:stack` fails on a version that differs. The run moves this project to the newest
release, and leaves releasing stack to its own repository. A shared package that breaks here stays
at its old version as an exception in `stack.json`, with what breaks and the issue opened for the fix.

## The workflow

- **Where:** T3 on the user's laptop, with Labs → Workflows on. The installed file is
  `~/.t3/workflows/mirana-deps.ts`; its reviewed copy is
  [mirana-deps.ts.txt](../operations/t3-workflows/mirana-deps.ts.txt), kept as text so the type
  check, lint, formatting and fallow skip it (it uses T3's globals, which it does not declare). The
  two must match byte for byte: a change goes through a PR to the copy, then is copied to
  `~/.t3/workflows/`, and `cmp` of the two prints nothing.
- **When:** it ticks every hour (`every("1 hour")`), and only while the laptop and T3 are up. Its
  `claim` step lets the first tick from Wednesday 09:00 local time through Sunday claim that ISO
  week, in a store transaction on the key `mirana/deps/claimed-week`; every other tick skips, and
  skipped runs stay out of run lists. It does not use a `daily` trigger: that skips a slot missed by
  more than 10 minutes, so a laptop asleep at 09:00 would lose the week. An hourly tick collapses
  the downtime into one run, which then claims the week. A week missed whole is caught up by the
  next one, since every run updates to the newest versions.
- **The steps:**
  1. `update`: an agent in a new worktree from `origin/main`, set up by the `t3.json` setup script,
     runs § The run, steps 0 to 11, and stops once the PR is open. It returns the PR's URL (none
     when nothing moved), how many packages moved, what was held back, the audit's findings and the
     majors waiting.
  2. `babysit`: the same thread babysits that PR and merges it under the shared merge
     grant (step 11).
  3. `week-merged`: the workflow waits until the PR shows as merged, so step 12 branches after it.
  4. `stack`: an agent opens § stack's PR when step 3 or 8 left a release waiting, and `stack-babysit`
     brings it to ready for Leo.
  5. `major-<package>`: one agent per npm major whose issue links no open PR yet, one at a time in
     the pool `mirana-validate`, each in its own worktree, runs step 12 for that package: it opens
     the PR, or, when the tree cannot pass, comments on the issue and opens none. Then
     `major-<package>-babysit`, in the same thread, babysits the PR and merges it when the shared
     merge grant allows, or leaves it ready for Leo and says which line of the grant it fails, or
     reports what blocks it. `major-<package>-merged` then checks on GitHub a merge the babysit
     reports, or a babysit that failed, before the next major branches from `main`. One major's
     failure, a reported merge GitHub does not show included, does not stop the run: the next
     major goes on.
  6. The run's result lists the week's PR, what was held back, the audit's findings, stack's PR,
     `majorsMerged`, each major GitHub shows as merged, with what its breaking changes touched, and
     `majorsForLeo`, each other major's PR, or why it has none, with what its breaking changes
     touched and why it was not merged.
- **Following a run:** Open workflows in T3's command palette, or `t3 workflow list` and
  `t3 workflow show <run>`. A run paused on a failed step goes on with `t3 workflow resume <run>`,
  which runs that step again; `t3 workflow cancel <run>` stops it. A run the week's PR stops
  (not merged) ends with the reason, and the PR waits for Leo.
- **The fallback:** the T3 scheduled task "Weekly dependency updates" this workflow replaced is
  paused, not deleted. Should the workflow stop running, turning it back on runs this same
  procedure every Wednesday at 09:00 in a new worktree thread, steps 11 and 12 in that one
  thread.

## The run

Each agent of the workflow runs its steps in its own worktree. None calls the `implement` skill as a whole: there are no seams to test first, only the steps below.

0. **Start from `origin/main`**: `git fetch origin && git merge --ff-only origin/main`, then
   `pnpm install --frozen-lockfile`. The worktree T3 makes can start from a commit behind
   `origin/main`; the install brings `node_modules` level with the lockfile the merge brought in.
1. **Update within each range**: `pnpm update`. That moves every caret range and every transitive
   dependency, and never crosses a major (on `0.x`, never a minor). `minimumReleaseAge` in
   `pnpm-workspace.yaml` stays in force: a version too new is left for next week, and the run never
   adds a `minimumReleaseAgeExclude` entry.
2. **Move this project's own exact pins**, which `pnpm update` leaves alone. For each dependency
   `package.json` pins to an exact version, the shared ones left out (§ Shared versions), newest first
   in the same major: `pnpm update <package>@<major>` resolves the newest version old enough, then
   `pnpm add -E <package>@<that version>` writes it back exact (the first command alone leaves the
   range `"<major>"`). `pnpm list --depth 0 --json` prints the version it resolved. `@playwright/cli`,
   the browser CLI agents verify with ([verification.md](./verification.md#drive)), is one of them.
3. **Move to the newest release of stack**, when it is newer than the one the workflows pin:
   `gh release list -R leomontigatti/stack` lists them, and
   `gh api repos/leomontigatti/stack/compare/<pinned>...<release>` what changed in between. When that
   is `versions.json` alone, and no shared version moves by a major (on `0.x`, by a minor), run
   `pnpm stack:sync --to <release>` and `pnpm install`. Otherwise leave stack where it is: the
   release waits for § stack's PR. Name it in the result, or the open PR that already moves to it.
   When `cf` or `@cloudflare/vite-plugin` moved, run `pnpm types:generate`: the runtime types
   follow the workerd they bring, and `pnpm check:worker-types` fails in CI until they are regenerated.
4. **Copy the dependency skills again**:
   `DISABLE_TELEMETRY=1 pnpm exec skills experimental_install --force --no-frozen-lockfile -a codex -a claude-code`.
   It copies every entry in `skills-lock.json` again from `node_modules`; a skill whose package
   did not move comes out unchanged ([agent-configuration.md](./agent-configuration.md#the-shared-workflow-and-what-stays-here)).
5. **Leave new skill grants denied.** When `pnpm permissions list` shows a package asking to
   provide skills that `permissions` in `pnpm-workspace.yaml` does not name, add a
   `skills: false` entry for it and name the package in the PR, so a person decides whether one of
   its skills is worth copying. The run approves no package.
6. **Retry each exception** in `stack.json`: remove it, sync, and run what its reason says broke. One
   that still breaks goes back, and so does one whose removal moves what it excepts (a package, an
   override, a tool) by a major, or by a minor on `0.x`: name it in the result, since that move is
   Leo's.
7. **Validate the whole tree**, since a bump reaches every suite: `pnpm check:stack`, `pnpm check`, `pnpm test:unit`
   and `pnpm test:workers` with no paths, then `pnpm build`, `pnpm check:dependency-audit` and
   `pnpm check:fallow`. `pnpm test:e2e` runs in CI ([validation.md](./validation.md#heavy)).
8. **Fix what breaks, or hold the package back.** A fix is code like any other, held to
   [coding-standards.md](./coding-standards.md). A package whose fix needs a change to a check script,
   a workflow or a check's settings is held back: that change is Leo's to merge. When a shared package
   breaks, in step 3's install or later, the release of stack step 3 moved to goes back whole: each
   exception step 6 dropped comes back first, with the version or file it held, then
   `pnpm stack:sync --to <the old one>`, `pnpm install`, `pnpm types:generate` and step 4 again, whose
   skills may be that release's. The release waits for § stack's PR like one step 3 left. Any other package the run cannot fix goes back to its old
   version and into `update.ignoreDeps` in `pnpm-workspace.yaml`, which `pnpm update`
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
10. **List the majors waiting.** Steps 1 and 2 never cross a major, so nothing else shows one.
    After them, `pnpm outdated --format json` gives each direct dependency's `current` and
    `latest`; a major is waiting when `latest` has a higher major, or, on `0.x`, a higher minor.
    A shared package's major is stack's to move: leave it out. Each one no open issue tracks yet gets
    an issue ([issue-tracker.md](./issue-tracker.md)) titled `Update <package> to <version>`,
    linking its release notes. Step 12 bumps it. A package in `update.ignoreDeps` is skipped: its own
    issue tracks it.
11. **Open the PR**, or go on to step 12 without one when `git diff --merge-base origin/main` is empty after step 10; the
    run's result then carries the audit's findings, what was held back and the majors
    waiting, since there is no PR to hold them. One PR titled
    `build(deps): update the npm dependencies for the week of <date>`,
    written by the `pr` skill. Its `## Review` record lists the packages that moved (from, to),
    the release of stack, the skills that changed, a new or widened instruction in
    a changed skill (it is instructions agents will follow, so it is read as such), the packages
    held back, the audit's findings and the majors waiting, each with its issue. The
    review tier is the one `review.py tier` prints. Then the PR is babysat by the `babysit-pr`
    skill until it is ready to merge, and merged under the shared merge grant the root
    `AGENTS.md` names. One that changes a check's settings is Leo's to merge, but for the
    exceptions in `stack.json` step 6 retries. So is one that moves any version by a major (on `0.x`,
    a minor), read in `git diff origin/main...HEAD` on the head you merge: a dependency of
    `package.json`, an override in `pnpm-workspace.yaml`, Node or pnpm. In the workflow, the
    `update` agent stops once the PR is open, and the `babysit` step does this in the same thread.
12. **Bump each major in its own PR**, once step 11's PR has merged or when there is none, so
    each branches from the week's `main`. One PR per package, so a bad major reverts alone and
    never holds the week's bump. Skip a package whose issue already links an open PR. For each
    other npm package's major step 10 found (in the workflow, one `major-<package>` agent per
    package, each in its own worktree):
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
    - Babysit it, and merge it when the shared merge grant allows; otherwise leave it ready for
      Leo, and say which line of the grant it fails. In the workflow, the
      `major-<package>-babysit` step does this, in that package's thread.

    The next package's major branches once this one has merged or waits for Leo. The run's result
    has a line per PR: what its breaking changes touched, and that it merged or why it waits.

## stack's PR

For a release of stack step 3 or 8 left waiting, once step 11's PR has merged or when there is none:

1. Branch from `origin/main`, then `pnpm stack:sync --to <release>` and `pnpm install`.
2. Read the release's notes and what changed in between, and fix what breaks here. A shared file is
   never edited here: when one breaks this project, except it in `stack.json` with its reason and an
   issue.
3. Validate as step 7 says.
4. Open the PR titled `build(deps): update stack to <release>`. Above `## Review`, list the versions
   that moved, each changed check script or workflow and what it changes, and the files removed. When
   the tree cannot pass, open no PR: leave an issue with what breaks and where.
5. Babysit it to ready, and leave the merge to Leo: it can change what decides a merge.

## Kept for the owner

The shared merge grant lets an agent merge a major's PR, but never one that moves these by a
major. They run in production, or are the stack this project chose, so a green tree says too little.

- **Every shared version** (§ Shared versions), which moves only by a release of stack.
- **The runtime stack**: `@tanstack/react-start`, `@tanstack/react-router`,
  `@tanstack/react-router-ssr-query`, `@tanstack/router-cli`; `react`, `react-dom`,
  `@types/react`, `@types/react-dom`; `cf` and every `@cloudflare/*` package; `drizzle-orm`,
  `drizzle-kit`; `better-auth`.
- **The rest of the stack**: `vite-plus`, `vite` and `vitest` (the toolchain); `@tanstack/react-query`,
  `@tanstack/react-form`, `@tanstack/react-table` (client data); `zod`; `date-fns`, `@date-fns/tz`;
  `@base-ui/react`, `shadcn`, `@shadcn/react`, `tailwindcss`, `@tailwindcss/vite` (the UI).
- **The assistant**: `@tanstack/ai` and every `@tanstack/ai-*` package
  ([ADR-0006](../adr/0006-patient-assistant-on-whatsapp.md)).

A package added to `package.json` that an ADR names as a stack choice joins the list in the same PR.

## What stays by hand

- **The merge of a major the shared merge grant does not allow**; on `0.x`, a higher minor is a
  major. The run opens its issue (step 10) and its PR (step 12), brings the PR to ready, and Leo
  merges it. A transitive dependency's major comes with its parent's.
- **A release of stack** that changes more than `versions.json`, or moves a shared version by a
  major: the run opens its PR (§ stack's PR), and Leo merges it.
- **A package in `update.ignoreDeps`**: its comment says what has to happen before it
  moves again, and the issue it names tracks that.
