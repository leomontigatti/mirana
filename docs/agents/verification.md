# Verification

How a session proves a change a user can see: a route, a component, a loader's output, an
action's feedback. The shared `implement` skill runs this at its step 4, and takes the
**before** at step 1, before the first edit. Skip it for what a browser cannot exercise: types,
tests, tooling, docs, and server code with no rendered surface. A browser check is not a
validation command, and CI does not run it.

## Launch

1. `pnpm dev:start`, in the foreground. It starts `pnpm dev` detached from your shell, so the
   server outlives the harness's time limit on background commands, which killed a `pnpm dev`
   started there; it logs to `.cloudflare/dev.log` and returns once the server answers, printing
   the URL, or the log's tail when it fails. On its first run in a worktree it picks the
   worktree's own port and writes it to the gitignored `.env.local`
   ([local-development.md](../operations/local-development.md#one-port-per-worktree)).
   Miniflare runs the Worker and the organization objects; each object applies the branch's
   migrations when it starts.
2. `pnpm dev:url` prints the URL again. Never open `.env.local` for the port: agents are denied
   it. The port is strict: a port another server holds fails loudly instead of moving.
3. Sign in at `/ingresar` through the dev sign-in: it lists the seeded members of the dev
   organization (`src/dev/world.ts`), one per role; pick the role the screen is for.

Data comes from the dev seed (`src/dev/seed.ts`), which fills the dev organization on the
sign-in page's first load, never from a copy of production. It lives in the worktree's
`.cloudflare/state/`. Create the other rows the screen needs through the app, with made-up names.

## Doctor

When the launch fails, check in this order:

- **An error on start from a migration**: the branch's to fix. To start from a fresh seed, stop
  the server and delete this worktree's `.cloudflare/state/`, never another worktree's.
- **The email and password sign-in instead of the dev one**: the worktree has a `.env` or
  `.env.local` with `BETTER_AUTH_SECRET`. Leave it; the
  browser suite (`pnpm test:e2e`) always runs on the dev sign-in.
- **Port in use**: `pnpm dev:stop` stops this worktree's own server; a port held by another
  worktree's server is that thread's, so leave it.
- **`node` or `pnpm` not found**: the `SessionStart` warning names it; the user fixes
  [PATH](./agent-configuration.md#the-agent-shells-path).

## Drive

Drive the system's Google Chrome with the Playwright CLI, a dev dependency:
`pnpm exec playwright-cli`.
Its scratch files go to `.playwright-cli/`, which is gitignored.

- The design width is 1440 × 900; check the touched screen at 1280 too when it has a table or a
  dense row.
- Done when the touched screens show no console error and no React warning.
- Click once the page has settled: on the dev server, a click before the page finishes loading
  submits a form as a plain request, and no save runs.
- A form with unsaved changes asks before the page unloads, and that prompt holds
  `playwright-cli` until `dialog-accept`. A `run-code` script that leaves such a form works in a
  new tab.

1. `pnpm exec playwright-cli -s=<name> open "http://localhost:<port>/<path>"`, then
   `resize 1440 900`.
2. Drive with `goto`, `click`, `fill`, `select`, `press`, and confirm with `snapshot` (or
   `find "<text>"`). Assert on the snapshot; it is what the page exposes.
3. Diagnose with `console` for errors, `requests` then `request <n>` for the network.
4. Capture with `screenshot --filename=.playwright-cli/<what>-before.png` (`-reference` for an
   approved prototype variant, and `-after`).

Quote any URL with a query string so the shell does not expand it. No CLI: run `pnpm install`;
no Chrome: stop and tell the user.

## Evidence

A change to what a screen looks like is shown as a reference and an after image, same screen,
account and size; a change to motion or interaction as a short recording instead. The reference
is the approved prototype variant when the change had one (§ Prototype), else a before. Images
come from `playwright-cli` `screenshot`.

- **Approved in the thread, never uploaded.** Show the captures to the user in the reply, each
  embedded by its absolute path under `<worktree>/.playwright-cli/`, for approval before the PR
  opens. The PR carries no images.
- **Made-up data only.** Screenshots show names and appointments: never put a real patient's data
  on screen for a capture.
- Never commit evidence images to the repo.

## Prototype

How the shared `prototype` skill's UI branch runs here.

- **Gates.** Lint and types run on a `prototype/*` branch as anywhere. The two fallow gates,
  `pnpm check:fallow` and `pnpm check:dupes`, skip it in the agent `Stop` hook and the pre-commit
  hook: variants and the switcher trip complexity and duplication by design, and the branch never
  merges. CI runs only on PRs to `main`, and a prototype branch opens none.
- **Reference capture.** For the implementation's evidence, add a worktree of the prototype
  branch (`git worktree add`), launch it there (it takes its own port), and capture the approved
  variant at the design width with the same seed member as the after. Remove the worktree after.
- **Style overrides.** A rule of [style-guide.md](./style-guide.md) the winner breaks changes in
  the implementation's PR, citing the winner comment.

## Cleanup

- `pnpm dev:stop` stops this worktree's dev server, found by its port and working directory.
  Never `pkill -f`.
- Close each T3 preview tab (`t3_preview_close`) and `playwright-cli` session
  (`pnpm exec playwright-cli -s=<name> close`) you opened: each holds a Chromium.

## Feature map

Which flow proves which area: one section per area, its paths, then the flow. The sections live
in the files below, so each reads whole. Add a section to the file of its area when a screen
lands, and read only the section you need: `grep -n '^### ' docs/agents/feature-map-*.md` lists
them with their lines.

- [feature-map-setup.md](./feature-map-setup.md): Document shell, theme, Sign-in and app shell, Offices and rooms, Staff, Schedules, Time off and closures, Availability, Patients, Insurers and coverages, Guardians and minors, Medical services.
- [feature-map-calendar.md](./feature-map-calendar.md): The calendar and booking, The to-reschedule list, Fields, Empty states, Tables, Form pages, A UI component.
- [feature-map-whatsapp.md](./feature-map-whatsapp.md): WhatsApp settings, Notifications.
- [feature-map-inbox.md](./feature-map-inbox.md): Inbox.
