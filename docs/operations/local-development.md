# Local development

From a fresh clone to a running dev server, and the git hook. No database, no keys
and no account: Miniflare runs the Worker and the organization objects locally
([ADR-0008](../adr/0008-cloudflare-workers-one-object-per-organization.md)).

## Prerequisites

- **Node**, the version in `.nvmrc` (`fnm use` or `nvm use` reads it).
- **pnpm**, the version in `packageManager`. Node 25 and later ship without Corepack, so
  install it once with `npm install -g corepack`, then run `corepack enable`, and pnpm picks
  the right version from the repo.
- **Vite+ (`vp`)** is a dev dependency, so `pnpm <script>` and `pnpm exec vp` find it.
  A global install is optional.
- **Git 2.32 or later**, for `vp staged` in the pre-commit hook.
- **gitleaks 8.30.1**: the pre-commit hook runs it when present, and only warns otherwise;
  CI runs it blocking, but the repo is public, so a leak CI catches is already pushed.
  Install instructions:
  `docs/operations/ci.md`, "Running the gates locally".

## First run

```sh
pnpm install                       # runs `prepare`, which installs the git hooks
pnpm dev                           # http://localhost:3000, or this worktree's port
```

With no auth secret, the app signs in through the **dev sign-in**: `/ingresar` lists the
dev organization's seeded members (`src/dev/world.ts`), and picking one signs in as
them. The dev organization is seeded on the sign-in page's first load
(`src/dev/seed.ts`). `pnpm dev` adds the QA world on top (`src/dev/qa-world.ts`), for going
through the screens by hand; the production build, which the browser suite drives,
seeds the dev world alone. The seed runs only on a fresh object, so an existing
`.cloudflare/state/` keeps what it was seeded with. Its data lives in `.cloudflare/state/`;
deleting that folder starts from a fresh seed.

Everything runs offline: the dev server and the built Worker start with remote
bindings off, so Workers AI's `AI` binding, which transcribes voice notes, is not
reached, and a voice note waits untranscribed as it would while Workers AI is down.
The object's tests fake transcription at its port.

WhatsApp shows only with `WHATSAPP_ENABLED=true`, which `.env.example` and a worktree's
`.env.local` set; a `.env` written before it existed lacks it, and the dev server then runs
as v1 deploys, with WhatsApp off ([infrastructure.md](./infrastructure.md#worker-settings)).

WhatsApp goes through underthing's channel (ADR-0019), which the dev server does not
run: with `WHATSAPP_FAKE_CHANNEL=true` (`.env.example` sets it) the Worker answers the
channel's calls itself (`src/dev/fake-channel.ts`). The seed connects the dev
organization's made-up number through it (an organization seeded before the channel gets
it at its next sign-in: sign out first), a message sent is accepted, and the media
ids `src/dev/fake-channel-media.ts` names are served. Without it, every call goes to
the `CHANNEL` binding, which reaches nothing unless underthing's channel runs beside
the dev server, and the number stays to connect.

`.env` is optional and gitignored. `.env.example` lists every variable the app reads:
the port, the fake channel, and the secret to sign in through Better Auth locally
instead of the dev sign-in. A name reaches the Worker only when `cloudflare.config.ts`
declares it for the mode (ADR-0021): the dev server's `development` mode declares every
one the app reads, and a new one is added there.

## Signing in for real

With `BETTER_AUTH_SECRET` in `.env.local` (any long random string, from
`openssl rand -base64 32`), `pnpm dev` signs in through Better Auth on `/ingresar`, with
email and password, against a local D1 database in `.cloudflare/state/`
(`src/server/auth.ts`). Create its tables once, again after a migration, and again when
`authDatabaseId` in `cloudflare.config.ts` changes: a local database is kept per id, so
the new one starts empty and the seed below gives its accounts the default password again:

```sh
pnpm auth:migrate                  # applies src/server/auth-migrations/ to the local D1
```

The sign-in page's first load seeds the dev organization as above and gives each of its
members an account with the password `mirana-dev` (`devPassword` in `src/dev/world.ts`),
for example `ana@prueba.example.com`, the admin. The seed never changes an existing
account. Better Auth's schema is
`src/server/auth-schema.ts`: after changing it, `pnpm auth:generate` writes the migration.

`pnpm install` installs the git hook dispatcher through `prepare`. To install without
hooks (for example in CI or a container), set `VP_GIT_HOOKS=0`.

## One port per worktree

The main checkout serves on port 3000. Each linked worktree (`git worktree add`) gets
its own port, written to a gitignored `.env.local` by `scripts/worktree-port.ts`, which
`pnpm dev` runs first. The port is chosen from the worktree's folder name and kept
across runs; a port another worktree already claims is skipped. The browser suite
serves on that port plus 10,000 (`tests/e2e/environment.ts`), so concurrent sessions'
servers never collide. Each worktree keeps its own `.cloudflare/` state. A worktree starts
with no `.env`, so the same `.env.local` starts with the settings of the committed `worktree.env`, which turns the
fake WhatsApp channel on, as `.env.example` does; a `.env.local` written before it lacks the line, which can be added by hand.
`pnpm dev:url` prints the checkout's dev URL, writing the port first the way `pnpm dev`
does when none is written yet.

## The organization's schema

The object's schema is the files `drizzle.organization.config.ts` lists, starting with
`src/organization/schema.ts`. Its migrations are generated from
them and committed under `src/organization/migrations/`; every object applies the ones it
has not run when it starts.

1. Change the schema.
2. `pnpm organization:generate`: writes the migration. It connects to nothing.
3. Restart `pnpm dev`, or run `pnpm test:workers`, to apply it.

A migration on `main` has run in deployed objects: never edit it; a schema change adds
a new one. `pnpm check:migrations` fails a commit that edits one.

## Tests

- `pnpm test:unit`: the `*.test.ts(x)` files.
- `pnpm test:workers`: the `*.workers.test.ts` files, in the Workers runtime, each file
  on real SQLite storage of its own ([tdd-db.md](../agents/tdd-db.md)).
- `pnpm test`: both.
- `pnpm test:e2e`: the browser suite against the production build
  ([tests/e2e/README.md](../../tests/e2e/README.md)).

## The git hook

`.vite-hooks/pre-commit` runs on every commit:

1. gitleaks over the staged diff (`.gitleaks.toml`); it warns and continues when the binary
   is missing;
2. `vp staged`, which runs `vp check --fix` on the staged files (the `staged` block in
   `vite.config.ts`), and re-stages what it fixed;
3. `pnpm typecheck` over the whole project;
4. `pnpm check:fallow`, against `origin/main` ([fallow.md](../agents/fallow.md));
5. the whole-tree checks CI also runs, each a few seconds at most: `pnpm check:comment-language`,
   `pnpm check:labels`, `pnpm check:file-tokens`, `pnpm check:type-assertions` and
   `pnpm check:migrations`.

Any failure stops the commit. To check that the hook is installed in this clone:

```sh
pnpm exec vp hooks status
```

`core.hooksPath` should read `.vite-hooks/_`. To turn hooks off in this clone only,
`pnpm exec vp hooks disable`; `pnpm exec vp hooks enable` turns them back on. Hooks
can be skipped with `git commit --no-verify`, which is why CI runs the same checks
blocking.

## Running the production build locally

```sh
pnpm build --mode e2e
DEV_SIGN_IN=true pnpm exec vp preview   # the built Worker, with the dev sign-in
```

A build has no dev server, so without an auth secret it refuses to serve unless
`DEV_SIGN_IN` is `true`; the browser suite runs it that way. Only a local mode such as
`e2e` declares `DEV_SIGN_IN` (`cloudflare.config.ts`): the `production` build that
`pnpm build` writes without `--mode` cannot take it. A deployed Worker never
sets it ([infrastructure.md](./infrastructure.md)).

## Stopping

`pnpm dev:stop` stops this worktree's dev server, by its port.
