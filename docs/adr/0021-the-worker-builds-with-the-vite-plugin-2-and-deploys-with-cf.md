# ADR-0021: The Worker builds with the Vite plugin 2 and deploys with `cf`

**Status**: accepted; built in #589's migration PR, deployed once its § Consequences say so.

Date: 2026-12-16. Decided with Leo (#589). Amended 2026-12-19, while building it: secrets
are declared by mode, so a new Worker's first deploy passes the required ones with
`--secrets-file`; the committed runtime types stay; the browser suite builds in its own
mode; and the deploy's checks read the live namespace, since a dry run cannot (the
sections below).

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
| Runtime types              | `wrangler types`                       | `cf workers types`, its runtime part kept (`pnpm types:generate`)                             |
| The built Worker, locally  | `wrangler dev --local`                 | `vp preview` of a build in a local mode                                                       |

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

## Secrets are declared by mode

A secret declared with `bindings.secret()` is required: a deploy without it fails. And
locally, a name reaches the Worker only when declared, from `.env`, `.dev.vars` or the
shell. So `cloudflare.config.ts` declares by mode:

- **`production`** (the build `cf deploy` uploads) and any tool that names no mode:
  `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` and `ORGANIZATION_ENCRYPTION_KEY`, which a
  deployed Worker cannot run without. `SETUP_SECRET`, deleted between setups, and
  `ANTHROPIC_API_KEY` are set on the Worker when needed and not declared; a secret set on
  the Worker stays across deploys either way.
- **`development`** and **`e2e`**: those three, the two optional ones, and the local flags
  `DEV_SIGN_IN`, `WHATSAPP_FAKE_CHANNEL` and `ASSISTANT_FAKE_MODEL`. A production build
  cannot carry the dev sign-in, since nothing declares it there.
- **`test`**: none. Each Workers test file sets what it needs through `miniflare.bindings`,
  and nothing in a developer's `.env` reaches the tests.

Values are set with `cf workers secrets update`, never in the repository. A new Worker's
first deploy is the one exception: no secret can be set on a Worker that does not exist,
so it passes the three required ones with `cf deploy --secrets-file`, from a file outside
the checkout deleted after, with none of them in the shell, whose values would win. The browser suite builds in the `e2e` mode for this, and serves
that build with `vp preview` (`playwright.config.ts`).

## The app keeps its own `Env`

`cf workers types` writes the runtime types with an `Env` inferred from the bindings,
which contradicts the hand-written `WorkerEnv` (`src/server/caller.ts`): its own Durable
Object binding comes out untyped and every declared secret required. So
`pnpm types:generate` keeps only the runtime part, committed as
`worker-configuration.d.ts` as before, and the plugin's own generation is not read
(`tsconfig.json` leaves `.cloudflare` out).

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

The migration PR built the move. What remains is its deploy, which needs Leo's go-ahead:

1. Before deploying: `pnpm exec cf deploy --dry-run` builds and checks the upload, but
   sends nothing, so it cannot show what Cloudflare does with the objects. What keeps
   them is Cloudflare's rule for the first deploy that switches from `migrations` to
   `exports`: every live class declared with the storage it has, which `Organization`
   (SQLite) is. So, stopping on any mismatch: first `cf durable-objects namespaces list --per-page 1000`
   (one page holding them all) shows `Organization` as `mirana`'s only namespace, with
   `use_sqlite: true` (note its id); only then `cf workers secrets list --worker mirana`
   shows the three required secrets, one missing being set before the deploy, which
   would fail without it (setting one deploys a version, so it waits for the check).
2. After merging, from `main`: record the live version's id (the last one Wrangler
   deployed), run `pnpm exec cf deploy`, check that the `Organization` namespace kept its
   id, then sign in at `/ingresar` and open `Conversaciones`. A different id means the
   objects were not carried over, which no rollback undoes: stop and take it to Leo (they
   hold test data only, infrastructure.md § Before real patient data). If the app fails,
   serve the recorded version again with
   `cf workers deployments create` at 100%, or from the dashboard's **Deployments**. The
   code goes back with a revert PR. The PR applies no D1 migration, so no schema needs
   undoing.

Outside this repo:

- **The infra repo**, in its own PR, merged once mirana's migration has deployed: the
  README's § Cloudflare says a repo on `cloudflare.config.ts` uses its own `pnpm exec cf`
  for everything its configuration describes (deploys, secrets, D1 migrations, rollbacks,
  logs), a repo still on `wrangler.jsonc` keeps its Wrangler, and the global `cf` stays
  for account-level work.
- **underthing** moves to `cf` too, right after mirana's deploy (underthing#22); until
  then it stays on Wrangler. Its bindings with mirana name Workers and entrypoints, not the tool that
  deployed them, so the two can differ meanwhile. **ringmaster**, on the Vite plugin 1.x,
  meets the same migration when it takes 2.x.

Governs: `cloudflare.config.ts`, `vite.config.ts`, `scripts/worker-types.ts`, `cloudflareTest`
