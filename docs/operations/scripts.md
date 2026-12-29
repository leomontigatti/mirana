# Scripts

Every script in `package.json`, one line each. ⚠️ marks a script that writes data
or deletes or rewrites files. The script names are a contract: CI and the git hook
call them by name, so renaming one means editing those too.

Scripts that call `scripts/*.ts` run under `tsx`.

## Development

- `dev`: `scripts/worktree-port.ts` (writes this worktree's own port and the fake WhatsApp
  channel to `.env.local` on first use; nothing in the main checkout), then `vp dev`, the dev server on `PORT`
  (default 3000): the Worker and the organization objects in Miniflare, with the dev
  sign-in when no `BETTER_AUTH_SECRET` is set. Strict port: if the port is taken, it fails rather
  than moving.
- `dev:start`: starts `pnpm dev` detached from the calling shell (its own session), logging to
  `.cloudflare/dev.log`, and returns once the URL answers, this worktree's running server
  included. Exits 1 when another worktree holds the port or the URL does not answer within
  2 minutes; a server it started is then stopped. What agents launch with ([verification.md](../agents/verification.md#launch)).
- `dev:url`: prints this checkout's dev URL, `http://localhost:<PORT>`, the port `pnpm dev`
  serves on (`scripts/worktree-port.ts --print`, writing it to `.env.local` first when
  none is written yet).
- `dev:stop`: stops the dev server this worktree runs, by port and working directory.
  It does not touch other worktrees' servers, and exits 1 if the port is held from
  outside this worktree.
- `routes:generate` ⚠️ rewrites `src/routeTree.gen.ts` from the route files. Generated,
  so only ever regenerate it, never edit it.
- `types:generate` ⚠️ rewrites `worker-configuration.d.ts`, the Workers runtime types for
  `cloudflare.config.ts`'s compatibility date and flags and the installed workerd
  (`scripts/worker-types.ts`, over `cf workers types`). It leaves out the `Env` that `cf`
  infers from the bindings: `Cloudflare.Env` is hand-written in `src/worker-env.d.ts`.
  Committed and generated, so rerun it after changing the compatibility date or flags or
  bumping `cf` or `@cloudflare/vite-plugin`, never edit it.

## Build and checks

- `build`: `vp build`, in the `production` mode. Writes the Build Output, the Worker, its
  assets and its configuration, to `.cloudflare/output`, which `cf deploy` uploads
  ([infrastructure.md](./infrastructure.md#deploy)).
- `check`: `vp check`: format check, lint and typecheck. This is what CI runs.
- `check:stack`: fails when a shared version or file differs from the release of
  [stack](https://github.com/leomontigatti/stack) the workflows pin, or an exception in `stack.json`
  no longer excepts anything. CI runs it.
- `stack:sync` ⚠️ rewrites those versions and files; `--to <release>` moves the pin too. Then
  `pnpm install`.
- `check:worker-types`: generates the runtime types again and fails when
  `worker-configuration.d.ts` differs from them by a byte: stale against
  `cloudflare.config.ts` or the installed workerd, or edited by hand. `types:generate`
  fixes it. CI runs it.
- `check:fix` ⚠️ `vp check --fix`: rewrites files in place to fix what it can.
- `typecheck`: `vp check --no-fmt --no-lint`. Typecheck only; the pre-commit hook runs it.
- `lint`: `vp lint`, Oxlint with the type-aware rules configured in `vite.config.ts`.
- `format`: `vp fmt`. Rewrites files in place.
- `format:check`: `vp fmt --check`. Reports, changes nothing.
- `check:dependency-audit`: fails on high and critical advisories this branch
  introduces, against `origin/main`. CI runs it.
- `check:fallow`: `fallow audit` gated on what this branch adds against `origin/main`
  ([fallow.md](../agents/fallow.md)). The agent `Stop` hook, the pre-commit hook and CI run it.
- `check:dupes`: `fallow dupes --quiet`, failing when duplicated lines pass
  `duplicates.threshold` (3%) of the whole codebase ([fallow.md](../agents/fallow.md)).
  The agent `Stop` hook, the pre-commit hook and CI run it.
- `check:pre-push`: CI's fast whole-tree checks (`check:worker-types`, `check:labels`,
  `check:verification-paths`, `check:comment-language`, `check:file-tokens`,
  `check:type-assertions`, `check:migrations`), then the unit and Workers test files
  `vitest --changed origin/main` picks: the ones a change since `origin/main` reaches, and
  every one when `package.json`, the Vite config or a Better Auth migration changed
  (`forceRerunTriggers` in `vite.config.ts`). Run before a push
  ([validation.md](../agents/validation.md#before-committing)); fetch `origin/main` first.
- `model-check`: `everystate`, a TLA+ model checker with TLC's flags and exit codes, run on
  demand on one spec: `pnpm model-check -config <Other>.cfg <path>/<Spec>.tla` (the `.cfg`
  beside the spec by default). Nothing runs it on its own; when a change needs it:
  [review.md](../agents/review.md#formal-verification).
- `check:pr-title`: the conventional-commit prefix and English subject rule, over the
  `PR_TITLE` environment variable. CI runs it on PR events.
- `check:labels`: fails when a workflow, a script or a doc under `docs/agents/` names
  a label outside the shared set and the project's extras, as
  `python3 -I ~/.agents/workflow/labels/sync.py --names` prints them (`AGENT_WORKFLOW_DIR`
  points it at another checkout, as CI does). It reads a label in a `gh` `--label`
  flag (in a doc, inside code only), a workflow condition, a jq `==` and any
  `priority:` or `source:` name; a bare `bug` or `question` is prose to it. CI
  runs it.
- `check:verification-paths`: fails when a `Paths:` line of a feature map doc
  (`docs/agents/feature-map-*.md`) names a path that matches no file, read from the repo root or, for a route, from
  `src/routes/`. CI runs it.
- `check:comment-language`: fails on Spanish prose in comments, test names, thrown
  `Error` messages, shell stderr, `#` and SQL `--` comments, and markdown, over the whole tree.
  Spanish marked as data (double-quoted in code, backticked in markdown) passes;
  `docs/adr/`, `docs/research/` and `docs/operations/whatsapp-templates.md` are
  exempt. CI runs it.
- `check:file-tokens`: fails on a tracked `.ts`/`.tsx` file under `src/` above
  5,500 estimated tokens (bytes / 4), with tests, generated files and
  `src/components/ui/` and `src/components/shadcn/` exempt, and on `AGENTS.md`, `GLOSSARY.md` or a
  `docs/agents/*.md` above 20,000 bytes or its allowance. `scripts/checks.json` holds
  what this and the other shared checks leave out. CI runs it.
- `check:type-assertions`: the ratchet on type assertions. Fails when a file's count
  differs from its entry in `scripts/type-assertion-allowlist.json`, when an entry is
  new or higher than on `origin/main`, when the lint override does not name exactly
  the listed files, and on a disable comment for the rule; it fails closed when it
  cannot read `origin/main`'s list or parse a file. `--write` rewrites the list from
  the tree, to lower an entry, and refuses a file it cannot parse. CI runs it.
- `check:migrations`: migrations on `main` are frozen. Fails when a `.sql` under
  `src/organization/migrations/` on `origin/main` is edited or deleted in what is
  staged, or when `meta/_journal.json` does anything but append entries, each with the
  next `idx` and a later `when`; it fails closed when `origin/main` is
  missing. The pre-commit hook and CI run it.
- `check:test-edits`: tests on `main` are not deleted or weakened. Fails when what is
  staged, against its merge base with `origin/main`, deletes a unit, Workers or e2e test
  file, holds fewer test cases in one (renames followed), or adds a `.skip`, `.only`,
  `.todo`, `.fails`, `.fixme`, `skipIf` or `runIf`; it fails closed when `origin/main`
  is missing. `ALLOW_TEST_EDITS=true` passes it, which only the `test-edits` workflow
  sets, from the PR's `allow-test-edits` label
  ([coding-standards.md](../agents/coding-standards.md#tests-on-main)). The pre-commit hook
  runs it as a warning; CI's `test-edits` blocks.

## Tests

- `test`: `test:unit` then `test:workers`.
- `test:unit`: `vp test --run --project unit`, the `*.test.ts(x)` files.
- `test:workers`: `vp test --run --project workers --project workers-auth --project workers-whatsapp-off`,
  the `*.workers.test.ts` files in the Workers runtime (Cloudflare's Vitest plugin): the
  organization object's methods on real SQLite storage, and the request-to-caller step.
  `workers-auth` runs the files `vite.config.ts` names with Better Auth's secret set, so
  the object uses Better Auth's accounts; `workers-whatsapp-off` runs those it names with
  WhatsApp switched off (`WHATSAPP_ENABLED`). No service or account needed.
- `test:unit`, `test:workers`, the two test runs of `check:pre-push`, `build` and `test:e2e` run
  under `scripts/test-lock.sh`, one machine-wide lock, so runs from several sessions queue, and
  each waits for free memory
  ([validation.md](../agents/validation.md#before-committing)).
- `test:e2e` ⚠️ installs Chromium, then runs `test:e2e:run` under that lock, held once over all of
  it: `vp build --mode e2e`, then `tests/e2e/prepare.ts`, which deletes the suite's
  own object storage (`.cloudflare/e2e-state`), then `playwright test`: the browser suite
  against the built Worker, served by `vp preview` with the dev sign-in on `PORT` plus 10000.
  The `e2e` mode builds the production Worker with the local names declared
  (`cloudflare.config.ts`), so the suite can turn the dev sign-in on.
  The build seeds the dev organization on its first sign-in page. Arguments go to
  Playwright, so `pnpm test:e2e tests/e2e/<spec>` runs one spec. It never touches the dev
  data. CI runs it in the `e2e` job ([tests/e2e/README.md](../../tests/e2e/README.md)).
- `eval:assistant`: the patient assistant's evaluation (#157), each booking conversation in
  `tests/evals/assistant/` on the named model candidates, under plain Node. Calls the
  providers' APIs and costs money, so it runs on demand, never in CI, and a session runs it
  only with Leo's approval ([validation.md](../agents/validation.md#the-assistants-evaluation);
  [tests/evals/assistant/README.md](../../tests/evals/assistant/README.md)). The unit
  test `tests/evals/loads.test.ts` loads every module the eval entry points import, under
  plain Node in CI, so one that stops loading fails before a paid run.
- `eval:voice`: the voice notes through each transcription option, then the transcript
  through one candidate. On demand, like `eval:assistant`.
- `eval:template-review`: the template review (#345) on the real model, through the app's
  own adapter, on a promotional text and a clean one. On demand, like `eval:assistant`.
- `eval:report`: re-scores saved `eval:assistant` runs with today's checks and folds them
  into one table. Offline: no API calls.

## The organization's data

- `organization:generate` runs `drizzle-kit generate` with `drizzle.organization.config.ts`:
  diffs the schema files it lists, the organization object's SQLite schema, against its
  snapshot and writes the migration and `migrations.js` index under
  `src/organization/migrations`, which the object applies on start. Offline. Commit what it
  writes, and never edit a migration that is already on `main`.
- `auth:generate` runs `drizzle-kit generate` with `drizzle.auth.config.ts`: diffs Better
  Auth's schema (`src/server/auth-schema.ts`) against its snapshot and writes the migration
  under `src/server/auth-migrations`. Offline. Commit what it writes, and never edit a
  migration that is already on `main`.
- `auth:migrate` applies `src/server/auth-migrations` to the local `AUTH_DB` D1 database
  in `.cloudflare/state/` (`scripts/auth-migrate.ts`: `cf d1 migrations apply` with the id
  `cloudflare.config.ts` gives, `--local`; more arguments go to it), for
  `pnpm dev` with `BETTER_AUTH_SECRET` ([local-development.md](./local-development.md#signing-in-for-real)).
- `setup:organization` ⚠️ runs `scripts/setup-organization.ts`: creates an organization,
  its office and its first admin, with `--url <worker url> --organization "<name>"
  [--id <organization id>] --office "<office name>" --address "<office address>" --name "<admin name>"
  --email <email> --password <starting password>`, and `SETUP_SECRET` in the environment,
  the Worker's secret of that name. It posts to the Worker's `/api/setup`, and the
  organization's object creates the office, and the admin in the auth database and in its member
  table, in one transaction. There is no
  public sign-up, so this is how a business comes to exist. The organization's id is
  `--id`, or the name's slug without it; a second run for the same id changes nothing and
  says so. The admin must replace the starting
  password at first sign-in. Dev needs none of it: the dev sign-in seeds its own
  organization.

## Lifecycle

- `prepare`: `vp config --no-agent || true`. Runs on every `pnpm install`. Installs the
  Vite+ git hook dispatcher into `.git`. Skip it with `VP_GIT_HOOKS=0`, or turn hooks off
  for a clone with `vp hooks disable` (`docs/operations/local-development.md`).
