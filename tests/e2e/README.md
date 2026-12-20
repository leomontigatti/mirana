# Browser suite

Playwright specs that drive the production build in Chromium, as a signed-in member
reaches it. They prove what no unit or DB test can: routes, loaders, hydration, and
the browser-only races a save or a slow search opens. `pnpm test:e2e` runs them
locally, and the `e2e` job in `.github/workflows/ci.yml` runs them on every PR.

## Running

```sh
pnpm test:e2e                                  # the whole suite
pnpm test:e2e tests/e2e/booking.spec.ts        # one spec, while working on its flow
```

Each run builds the app in the `e2e` mode (`vp build --mode e2e`, the production Worker
with the local names declared), clears the suite's own object storage (`prepare.ts`,
`.cloudflare/e2e-state`), and serves the build with `vp preview` on its own port, `PORT` plus 10000, with the dev sign-in (`playwright.config.ts`), so a run
never touches the dev data or a dev server. No keys or account are needed. The first run
on a machine needs the browser: `pnpm exec playwright install --only-shell chromium`.

A failure leaves its trace and screenshots in `test-results/e2e/`; `pnpm exec
playwright show-trace <trace.zip>` replays one. CI uploads them as the `e2e-traces`
artifact.

## What knows the backend

The specs know the app only through the browser and `world.test-support.ts`, the seeded data, so they prove the app
the same before and after a change of backend (ADR-0008, ADR-0017). Two files know it,
and a port swaps those alone:

- `prepare.ts`: clears the object storage. The build seeds the dev organization
  (`src/dev/seed.ts`) through the object's own methods on the sign-in page's first load,
  and `world.test-support.ts` reads its data from `src/dev/world.ts`.
- `auth.setup.ts`: the `setup` project signs each role in through the dev sign-in on
  `/ingresar` once and saves its browser state under `.auth/`, which every spec starts from.

One spec is the exception: `real-sign-in.spec.ts`, the `real-sign-in` project, signs in
with email and password through Better Auth. `playwright.config.ts` serves the same build a
second time for it, on `PORT` plus 20000, with a made-up `BETTER_AUTH_SECRET` and
`SETUP_SECRET` and its own storage (`.cloudflare/e2e-real-state`, where the server applies the
auth database's migrations before it starts). The spec creates its own organization through
`/api/setup`, as `pnpm setup:organization` does, signs its admin in with the starting
password, replaces it on `/cambiar-contrasena` and signs out. A new password is checked
against Have I Been Pwned, so this spec needs the network.

underthing's channel is answered inside the Worker (`src/dev/fake-channel.ts`): `playwright.config.ts`
turns it on with `WHATSAPP_FAKE_CHANNEL`, the dev seed connects a made-up number through it, so a
reply from the inbox goes out, and a spec delivers a patient's message to the dev organization by
posting it to `/api/fake-channel`, as the channel would. It runs only with no Better Auth secret,
so never on a deployed Worker.

No spec queries the database or calls the auth server.

## Writing a spec

- Locate by role and accessible name or label. Assert on structure and on the data the
  spec chose (a name, a date, a time), never on a sentence the app shows
  ([coding-standards.md](../../docs/agents/coding-standards.md#testing)).
- Load a page with `visit(page, url)` (`steps.test-support.ts`), never `page.goto`
  (the `tests/no-bare-goto` lint rule): `visit` waits until React has hydrated the
  page, marked by `HydrationMark` (`src/components/hydration-mark.tsx`). The server's HTML shows a page before
  its handlers answer, so a click there is lost or leaves for a full page load, and
  typed text is dropped when React hydrates (#545). A sign-in or sign-out loads the
  app afresh too: wait with `waitForHydration(page)` before acting on the page it
  lands on.
- A race spec holds the server with `holdServerFunctions` and checks the whole window:
  a retrying assertion passes as soon as the right state replaces the wrong one, so
  sample the page while the call is held, or record every address it shows.
- Data a spec changes is its own: it registers the patient it books, or writes a value
  no other spec writes, so the specs pass in any order and side by side. Every
  `pnpm test:e2e` starts from a fresh seed.
- No retries: a spec that needs one is a flake to fix, and the job becomes required
  only after weeks without one.
