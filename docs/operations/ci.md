# Continuous integration

What gates a PR to `main`, what each gate runs, and how the pins behind it are
bumped. The jobs are the ones
[leomontigatti/stack](https://github.com/leomontigatti/stack) holds for every sibling project, and
each one's reasoning lives in the comments of its workflow file there; this page is the index.

## Required contexts

Five contexts should be required on `main` in branch protection. Required contexts
are a repo setting, not a file here: renaming or adding a job does not update
protection, so changing the list is a human step in the repo settings.

- `ci / checks` (`ci.yml`): secrets scan over the PR's commits, `pnpm check:stack`, `pnpm check:worker-types`, `pnpm check`,
  `pnpm check:labels`, `pnpm check:verification-paths`, `pnpm check:comment-language`, `pnpm check:file-tokens`,
  `pnpm check:type-assertions`, `pnpm check:migrations`, `pnpm check:dependency-audit`, `pnpm check:fallow`, `pnpm check:dupes`, `pnpm test:unit`, `pnpm test:workers`
  and `pnpm build`. No database service: `test:workers` runs the organization object in
  Miniflare.
- `ci / actions-gate` (`ci.yml`): zizmor and actionlint over `.github/workflows/`, and zizmor
  over `.github/dependabot.yml`.
- `pr-title / pr-title` (`pr-title.yml`): the `check:pr-title` script over the PR title, under
  plain Node with no install. It lives in its own file because it needs the `edited`
  event, which fires on a body edit too; it runs then as well, since a skipped job
  would report the context as success over a failed title.
- `review-record` (`review-record.yml`): the shared `review-record` action from
  `leomontigatti/agent-workflow` over the PR body's `## Review` record. It fails a
  record missing a reviewer the diff's tier needs (the tier comes from the
  `review-paths` block of [review.md](../agents/review.md)) and a code commit pushed
  after the reviewed one. Dependabot's PRs pass without one; a draft is skipped
  until it is marked ready. Its own file for the same `edited` reason as `pr-title`.
- `test-edits / test-edits` (`test-edits.yml`): the `check:test-edits` script, under plain Node with
  no install: no test file on `main` deleted, none with fewer test cases, and no skip,
  `only`, `todo`, expected failure or run condition added
  ([coding-standards.md](../agents/coding-standards.md#tests-on-main)). The PR's
  `allow-test-edits` label, which only Leo adds, passes it. Its own file so that
  `labeled` and `unlabeled` re-judge the PR without rerunning `ci.yml`.

Not required yet:

- `ci / e2e` (`ci.yml`): `pnpm test:e2e`, the browser suite, on every PR in parallel with
  `checks`. Make it a required context after about two weeks of PRs without a flaky
  run, counted from the PR that added it; a failure that a rerun turns green restarts
  the count. Until then a red `e2e` is read, not ignored: a real failure blocks the
  merge like any other.

Also required, in branch protection: direct pushes to `main` forbidden, and no
bypass of these rules, since agents push as the maintainer's account. Branches need
not be up to date with `main` to merge; `main` is tested after each merge instead
(§ On `main`).

## On `main`

`ci.yml` runs again on every push to `main`, that is after every merge, each with a
run of its own that a later merge does not cancel. Two PRs green on their own can
break `main` together, and this run is where that shows. On it `origin/main` is the
pushed commit, so the diff is empty and counts as code: every step runs, gitleaks scans
the pushed commits (`before..HEAD`, the squash commit no PR run scanned), and the two
gates that judge what a branch introduces, the dependency audit and `fallow audit`,
skip, since their PR ran them. GitHub skips a push run whose commit message holds `[skip ci]` or a
sibling marker, so a PR title never carries one: it becomes the squash commit's subject.

A red run on `main` is fixed forward: a new PR from `main` that repairs it, through
the same gates, never a revert pushed directly or a rerun until it is green. Until it
merges, every PR branched from the broken commit inherits the failure; say so in their
reports rather than fixing it on each.

## What `checks` does, in order

1. **Fetch `origin/main`** with full history, once, for every step below that
   compares against it. Never `--depth=1`: fallow needs the merge base. On a push to
   `main` it is set back to the pushed commit, so a merge landing meanwhile cannot make
   the ratchets compare this commit with a newer `main`.
2. **Classify the diff.** A diff made only of `*.md` files and `docs/` is
   docs-only: steps 11 to 15 skip on it, except `test:unit`, which reads
   `GLOSSARY.md` and the tracked Markdown. The job still reports, so the required
   context passes. An empty diff counts as code, and a rename counts its old path.
   The skip is per step, not a `paths:` filter on the workflow, because a required
   context that never runs stays pending and blocks the merge.
3. **gitleaks** over `origin/main..HEAD` (the PR's own commits), or over the pushed
   commits on a push to `main`. Rules in
   `.gitleaks.toml`. The same scan runs locally as the first line of
   `.vite-hooks/pre-commit`, which warns when the binary is missing; CI is the blocking
   half. gitleaks and GitHub push protection are the secret scans; the GitGuardian app
   was removed on 2026-11-03 because its non-required check duplicated them and
   flagged test literals.
4. **`vp install --frozen-lockfile`** after `voidzero-dev/setup-vp`, which installs
   Node from `.nvmrc` and pnpm from `packageManager`.
5. **`pnpm check:worker-types`**, then **`pnpm check`** (`vp check`): the committed
   `worker-configuration.d.ts` is current with `cloudflare.config.ts` and the installed
   workerd, then format, lint and typecheck.
6. **`pnpm check:labels`**: every label a workflow, script or agent doc names in a
   `--label` flag, a workflow condition or a `priority:`/`source:` name is a label the
   shared `labels/sync.py --names` prints ([issue-tracker.md](../agents/issue-tracker.md#labels)).
   The step before it checks out `leomontigatti/agent-workflow` at the commit
   `review-record.yml` pins, so the label set moves with that action's Dependabot bump.
   Then **`pnpm check:verification-paths`**: every path the feature map
   ([verification.md](../agents/verification.md#feature-map)) names matches a file.
7. **`pnpm check:comment-language`**: no Spanish engineering prose anywhere in the
   tree ([coding-standards.md](../agents/coding-standards.md#code-language)).
8. **`pnpm check:file-tokens`**: no source file under `src/` above the
   estimated-token ceiling (shadcn's `src/components/ui/` exempt), and no agent doc
   above 20,000 bytes or the allowance its two oversized docs hold.
9. **`pnpm check:type-assertions`**: the type-assertion ratchet, whose allowlist
   only falls ([coding-standards.md](../agents/coding-standards.md#type-assertions)).
10. **`pnpm check:migrations`**: every migration on `origin/main` is unchanged and
    the journal only appends ([coding-standards.md](../agents/coding-standards.md#mirana-rules)).
11. **`pnpm check:dependency-audit`**: fails only on high and critical advisories this
    branch introduces, compared with `origin/main`. Skipped on a push to `main`.
12. **`pnpm check:fallow`**: dead code, unused dependencies and duplication this
    branch introduces ([fallow.md](../agents/fallow.md)). Exit 2 (fallow could not
    run) fails the job too. Skipped on a push to `main`.
13. **`pnpm check:dupes`**: the whole codebase's duplicated lines against the 3%
    ceiling ([fallow.md](../agents/fallow.md#the-gate)).
14. **`pnpm test:unit`** and **`pnpm test:workers`**.
15. **`pnpm build`**: the production build a deploy ships
    ([infrastructure.md](./infrastructure.md#deploy)).

## What `e2e` does, in order

1. **Fetch `origin/main` and classify the diff**, as `checks` does: on a docs-only
   diff every later step skips and the job still reports.
2. **`vp install --frozen-lockfile`** after `setup-vp`.
3. **Install Chromium**: the headless shell of the pinned `@playwright/test`.
4. **`pnpm test:e2e`**: the build in the `e2e` mode, the suite's object storage cleared, the
   Worker served by `vp preview` with the dev sign-in (no keys, no database service),
   then the specs, two workers, no retries.
5. **On failure, upload `test-results/e2e/`** as the `e2e-traces` artifact: each failed
   spec's trace and screenshots, made-up data only.

How the suite is built and what a spec may assume: [tests/e2e/README.md](../../tests/e2e/README.md).

## Waiting on CI from a session

`gh pr checks <n> --watch` blocks until every check on the PR is terminal and exits
non-zero when one failed. After a force-push, check the run id it reports against
`gh run list --branch <branch>` before reading a cancelled run as red.

## Pins

Every external tool is pinned to an exact version, and every action to a commit SHA with its tag in a
comment. One commit of stack, pinned in `ci.yml`, `pr-title.yml` and `test-edits.yml`, holds the rest:
the actions of the shared jobs, gitleaks, actionlint and zizmor with their checksums, Node, pnpm and
the shared packages. `pnpm check:stack` fails on a difference, and `pnpm stack:sync --to <release>`
moves all of it. The weekly workflow does that, and bumps this project's own packages
([dependency-updates.md](../agents/dependency-updates.md)).

`review-record.yml` pins its own actions, `actions/checkout` and
`agent-workflow/actions/review-record`, which Dependabot bumps weekly within their major
(`.github/dependabot.yml`). A major of one stays a hand-written issue.

## Running the gates locally

Everything in `checks` is a `pnpm` script, so a session can run it before pushing.
fallow and the audit compare against `origin/main`; fetch it first
(`git fetch origin main`). `actionlint` and `zizmor` are optional locally.

### Installing gitleaks locally

Required on every machine that commits. The pre-commit hook only warns and skips when the
binary is absent, and the repo is public, so CI catches a leak only after it is pushed.
Use the
version `GITLEAKS_VERSION` names in stack's `project-ci.yml`:

```sh
curl -fsSL -o /tmp/gitleaks.tar.gz \
  https://github.com/gitleaks/gitleaks/releases/download/v8.30.1/gitleaks_8.30.1_linux_x64.tar.gz
tar -xzf /tmp/gitleaks.tar.gz -C /tmp gitleaks && sudo mv /tmp/gitleaks /usr/local/bin/
```
