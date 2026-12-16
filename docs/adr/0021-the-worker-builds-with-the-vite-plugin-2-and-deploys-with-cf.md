# ADR-0021: The Worker builds with the Vite plugin 2 and deploys with `cf`

**Status**: accepted; not built yet. The migration is one planned PR (#589), after
`@cloudflare/vitest-plugin` 1.12.0 clears `minimumReleaseAge` on 2026-12-19.

Date: 2026-12-16. Decided with Leo (#589).

`@cloudflare/vite-plugin` 2.x no longer reads `wrangler.jsonc`: it takes its Worker from
`cloudflare.config.ts`, writes a Build Output to `.cloudflare/output`, and Wrangler cannot
deploy that output; `cf deploy` does. mirana moves to it whole: `cloudflare.config.ts`
becomes the one Worker configuration, and the repo's own `cf` (Cloudflare's CLI, pinned in
`devDependencies` and run as `pnpm exec cf`) does everything that configuration describes:
deploys, Worker secrets, D1 migrations, versions and rollbacks, logs and runtime types.
Wrangler and `wrangler.jsonc` leave the repo. The tests read the same file.

## One tool, one configuration

Keeping Wrangler for secrets, D1 and rollbacks would keep `wrangler.jsonc`:
`wrangler d1 migrations apply` finds its database in a Wrangler configuration file and
takes no id in its place. Two Worker configurations that must agree is what the move is
for ending. `cf` covers every step the deploy needs:

| Step                       | Before (Wrangler)                      | After (`pnpm exec cf`)                                                                        |
| -------------------------- | -------------------------------------- | --------------------------------------------------------------------------------------------- |
| Sign in                    | `wrangler login`                       | `cf auth login` (its own credentials)                                                         |
| Deploy                     | `pnpm build`, `wrangler deploy`        | `cf deploy` (builds, then uploads and deploys a version)                                      |
| Secrets                    | `wrangler secret put\|delete`          | `cf workers secrets update\|delete\|list`                                                     |
| Auth database's migrations | `wrangler d1 migrations apply AUTH_DB` | `cf d1 migrations apply <database id> --dir <migrations>`                                     |
| Rollback                   | `wrangler rollback`                    | `cf workers versions list`, then `cf workers deployments create` at 100% of the older version |
| Logs                       | `wrangler tail`                        | `cf observability tail`                                                                       |
| Runtime types              | `wrangler types`                       | the plugin writes `.cloudflare/types/index.d.ts`; `cf workers types` by hand                  |
| The built Worker, locally  | `wrangler dev --local`                 | `cf dev`                                                                                      |

`cf` has no `rollback` command: a rollback is a deployment of an older version. The old
caveats stand: an object that ran a newer migration keeps its schema, so only an additive
migration rolls back safely, and never past the deploy that moved the auth database to
`mirana-auth`.

## Durable Objects are declared, not migrated

`cf` has no tagged `migrations` list. `cloudflare.config.ts` declares each class that lives
today under `exports`, `Organization` with SQLite storage, and `cf deploy` makes the account
match. `v2` and `v3` (the old directory's class, created and deleted) have nothing to
declare. A class created, deleted or renamed goes out with `cf deploy`, never a version
upload, and no rollback undoes it: that is a one-way door in review.

## Secrets are declared by name

`cloudflare.config.ts` names each secret the Worker reads with `bindings.secret()`, in
place of `wrangler.jsonc`'s comment, so the configuration and the types say what a deploy
needs. Values are set with `cf workers secrets update`, never `cf deploy --secrets-file`,
and never in the repository.

## The tests read `cloudflare.config.ts`

The object's tests stay in the Workers runtime on `@cloudflare/vitest-plugin`, from
1.12.0, which reads `cloudflare.config.ts` through `cloudflareTest({ config: true })`. The
`miniflare` overrides stay: the made-up encryption key, the stand-in for `CHANNEL`, and the
auth migrations from `readD1Migrations`, which reads a directory and is unchanged. The
migration waits for 1.12.0 to clear `minimumReleaseAge`, with no exclusion.

## Considered options

- **Wrangler for secrets, D1 and rollbacks; `cf deploy` for the build only.** It keeps
  `wrangler.jsonc` for D1, so two configurations, and two sign-ins.
- **`@cloudflare/test-server`.** It runs the built output from Node, outside the runtime
  the object's tests use, and is 0.2.0, marked experimental.
- **Stay on 1.x.** `@cloudflare/vite-plugin` 1.72.2 is the last 1.x release npm tags,
  every release since is 2.x, and the weekly dependency update stops at it each week.
- **Migrate before vitest-plugin 1.12.0 clears `minimumReleaseAge`.** Two days saved for
  a `minimumReleaseAgeExclude` entry on a package one day old.

## Consequences

The migration PR, item by item:

1. Run `pnpm exec cf migrate` on a clean tree (it detects the Vite plugin and writes
   `cloudflare.config.ts`), then resolve what it leaves: the `Organization` export with
   SQLite storage in place of `migrations`, the custom domain `app.rubenssalud.com.ar`,
   `workers_dev` and `preview_urls` off, the `CHANNEL` service binding with its entrypoint
   and props, `AI` remote, `AUTH_DB` with its id, `observability`, the compatibility date
   and flags, `main`, and each secret by name. Each comment `wrangler.jsonc` carries moves
   beside its line.
2. Pin `cf` in `devDependencies`; bump `@cloudflare/vite-plugin` to 2.x and
   `@cloudflare/vitest-plugin` to 1.12.x; drop `wrangler` and its pin, and delete
   `wrangler.jsonc`.
3. `vite.config.ts`: the plugin's call reads `cloudflare.config.ts` (the `ssr` environment
   and `remoteBindings: false` stay); `cloudflareTest` takes `config: true` in place of
   `wrangler: { configPath }`.
4. Types: `.cloudflare/types/index.d.ts` replaces `worker-configuration.d.ts`, `tsconfig`
   includes it, and `types:generate`, `check:worker-types` and the CI step at
   `.github/workflows/ci.yml` (the runtime-types check) change or go to match.
5. `.cloudflare/output` and `.cloudflare/state` are gitignored and left out of lint and
   Fallow; `.wrangler` goes from those lists once nothing writes it.
6. Local state moves from `.wrangler/state` to `.cloudflare/state`: `auth:migrate` becomes
   `cf d1 migrations apply <id> --local --dir src/server/auth-migrations`; the browser
   suite (`playwright.config.ts`, `tests/e2e/environment.ts`) serves the build with
   `cf dev` and applies its migrations with `--persist-to`; housekeeping's per-worktree
   databases and `local-development.md` follow.
7. Every Wrangler command and mention elsewhere follows: `infrastructure.md` (deploy,
   secrets, D1, rollback with the table above, removing a copy), `scripts.md`, `ci.md`,
   `verification.md`, `review.md`, `research.md`, `scripts/setup-organization.ts`'s
   message, `drizzle.auth.config.ts`'s comment, and the comments in `src/`. Afterwards
   `git grep -il wrangler` lists only what keeps Wrangler as history: this ADR, ADR-0001's
   amendment, the ADR index, and the infrastructure doc's record of the move to `mirana`,
   done with Wrangler.
8. `dependency-updates.md` drops #589 as the parked example and names `cf` with the
   runtime stack whose majors Leo merges, in `wrangler`'s place.
9. The `Governs:` lines of this ADR and ADR-0008, and ADR-0018's line on what names the
   deployed Worker, name `cloudflare.config.ts` in place of `wrangler.jsonc`; this ADR's
   Status line loses "not built yet".
10. Before merging, `pnpm exec cf deploy --dry-run` shows `Organization` unchanged with no
    class created or deleted, and the same bindings, domain and `workers_dev: false`.
11. The deploy: record the live version's id (the last one Wrangler deployed), run
    `pnpm exec cf deploy`, then sign in at `/ingresar` and open `Conversaciones`. If it
    fails, `cf workers deployments create` at 100% of the recorded version; if that is
    refused, deploy the previous commit with its own Wrangler. The code goes back with a
    revert PR. The PR applies no D1 migration, so no schema needs undoing.

Outside this repo:

- **The infra repo**, in its own PR, merged once mirana's migration has deployed: the
  README's § Cloudflare says a repo on `cloudflare.config.ts` uses its own `pnpm exec cf`
  for everything its configuration describes (deploys, secrets, D1 migrations, rollbacks,
  logs), a repo still on `wrangler.jsonc` keeps its Wrangler, and the global `cf` stays
  for account-level work.
- **underthing** moves to `cf` too, later and in its own repo; until then it stays on
  Wrangler. Its bindings with mirana name Workers and entrypoints, not the tool that
  deployed them, so the two can differ meanwhile. **ringmaster**, on the Vite plugin 1.x,
  meets the same migration when it takes 2.x.

Governs: `wrangler.jsonc`, `vite.config.ts`, `cloudflareTest`
