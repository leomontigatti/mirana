# ADR-0001: Application stack

**Status**: accepted

Date: 2026-10-12. Amended 2026-10-27:

- The shadcn/ui components are built on Base UI (the `base-nova` style), not Radix.

Amended 2026-11-02 (#91): `rrule` is dropped. It came with the bootstrap and nothing
ever imported it: schedules are weekdays with times and validity dates, expanded with
`date-fns` ([ADR-0003](./0003-scheduling-and-clinical-records.md)).

Amended 2026-11-06 (#125): when the port lands, the app runs on Cloudflare Workers, with
each organization's data in a SQLite Durable Object
([ADR-0008](./0008-cloudflare-workers-one-object-per-organization.md)), and staff sign in
through Clerk (ADR-0009, since deleted). Nitro, Postgres, pg-boss and Better Auth go,
and with them the reasons below for Drizzle's RLS support, for pg-boss and for Better
Auth over Clerk. Until then, the table describes the code.

Amended 2026-12-04 (LEO-68): staff sign in with Better Auth again, on a D1 database the
Worker owns ([ADR-0017](./0017-staff-sign-in-with-better-auth-on-d1.md)), and Clerk is
gone, so the reason below for Better Auth over Clerk holds again.

Amended 2026-12-03 (LEO-63): TanStack DB is not adopted, now for a reason beyond its age. A spike put the
calendar on it and found about twenty times the code for the same invalidation; screens read live data through
TanStack Query and the organization's object signals changes ([ADR-0016](./0016-live-updates-by-signal.md)).

Amended 2026-12-07: Vercel's UI SDK (`@ui-sdk/core` and `@ui-sdk/react`, github.com/vercel-labs/ui),
evaluated on 2026-11-13 at 0.1.0-beta, is not adopted. It does Base UI's job (headless behaviours, focus,
popups, selection, ARIA), and switching gives up shadcn's registry and CLI and `@shadcn/lint`, and rewrites
`src/components/ui/`. Its agent bridge (`createAgent`, WebMCP) lets a model drive components without
clicking, which nothing here needs: there is no assistant in the app, patients do not sign in, and UI
verification clicks in a real browser. Revisit at 1.0, or when the calendar needs an interaction Base UI
lacks, such as drag to reschedule with a keyboard alternative or arrow keys across the appointment grid;
then `@ui-sdk/core` serves that one component beside Base UI.

Amended 2026-12-29: UI SDK is adopted, which reverses the paragraph above. What changed is not UI SDK but
the reason for a component library: mirana, ringmaster and clockwerk now share one, kept in
[stack](https://github.com/leomontigatti/stack) (`files-ui-sdk/`) with the guide that goes with it, so a
fix or a decision about the interface is made once. Its behaviour is UI SDK's (Apache-2.0) and its looks
are shadcn/ui's (MIT). The screens move an area at a time: `src/components/ui/` holds the shared
components, changed only in stack, and `src/components/shadcn/` the old ones, on Base UI, until the last
screen that uses them has moved; then Base UI, TanStack Form and Table and `@shadcn/lint` go. UI SDK is a
beta: it is pinned exactly, and moves only with a release of stack.

Amended 2026-12-16: TanStack Hotkeys (`@tanstack/react-hotkeys`, tanstack.com/hotkeys), evaluated at v1
beta, is not adopted yet. The one shortcut of our own is Tab in the reply's box, four lines of `onKeyDown`
on the box it acts on; the library would add a beta dependency for it and help least there, since its
handling of focus in text fields is built for page-wide shortcuts. Adopt it with the first ⌘/Ctrl
shortcut (such as ⌘+Enter to send), the first shortcut that works outside the box with focus, or a list
of shortcuts shown to staff: then its `Mod` key, its labels for `Kbd` (`⌘ ↵` or `Ctrl+Enter`),
`aria-keyshortcuts`, scopes and conflict warnings earn their place, and Tab moves to it too. On
adoption, declare every shortcut in one module with `defineAppHotkeys` and extend `ui/no-key-handler`,
which catches only `onKeyDown` and `keydown` listeners, to allow `useHotkey` only for a shortcut declared
there, so each shortcut stays Leo's call (coding-standards.md § Keyboard).

Amended 2026-12-16 (#589): the Worker builds with `@cloudflare/vite-plugin` 2.x from
`cloudflare.config.ts`, and the repo's `cf` deploys it and sets its secrets, D1 migrations
and rollbacks; Wrangler and `wrangler.jsonc` go
([ADR-0021](./0021-the-worker-builds-with-the-vite-plugin-2-and-deploys-with-cf.md)).

Amended 2026-11-02: TanStack Virtual is dropped. Nothing imported it, and no list needs it: the
patient registry is paged and the calendar is a fixed grid. A list that grows past paging adds it back.

Rubens is a booking app for a health care business: receptionists and
professionals, several offices, rooms that are shared or exclusive, and — for the
professionals whose practice needs it — a clinical history per patient. The stack
was chosen for that shape, not inherited wholesale from En Escena.

| Concern         | Choice                                               |
| --------------- | ---------------------------------------------------- |
| Framework       | TanStack Start (React 19), served by Nitro on Node   |
| Toolchain       | Vite+ (`vp`): Vite, Vitest, Oxlint, Oxfmt, Rolldown  |
| Database        | Postgres 17                                          |
| ORM             | Drizzle, with raw SQL migrations where Drizzle stops |
| Auth            | Better Auth with the organization plugin             |
| Client data     | TanStack Query; TanStack Form and Table for UI       |
| Validation      | Zod 4                                                |
| Background jobs | pg-boss, in the same Postgres                        |
| Dates           | `date-fns` 4 and `@date-fns/tz`                      |
| UI              | Shared components on UI SDK, and Tailwind 4          |

## Why each, where it was a real trade-off

- **TanStack Start over React Router and Next.js.** The calendar keeps its state
  in the URL (date, office, professional, view), and TanStack Router validates and
  types search params end to end. The app is behind login, so Next.js's strengths
  (RSC, static rendering, edge) buy nothing, and its build is not Vite. React
  Router was the safer, more mature option; TanStack Start was taken knowing it
  churns faster.
- **Vite+ from day one.** It is one CLI over tools En Escena already ran
  separately. 1.0 shipped on 2026-09-28, so it is young; the escape hatch is cheap
  because every piece underneath is the plain upstream tool.
- **Drizzle over Prisma.** The hard parts of this schema are Postgres features:
  exclusion constraints, row-level security, triggers. Drizzle sits closest to SQL
  and declares RLS policies natively. TanStack has no ORM; TanStack DB is a
  client-side store and is deliberately not adopted yet (pre-1.0).
- **Better Auth over Clerk.** Self-hosted, no per-user pricing, and no patient
  data in a third-party identity vendor.
- **pg-boss over Trigger.dev or Inngest.** Job payloads carry patient names,
  phone numbers and appointment times. A queue inside our own Postgres keeps that
  data in our infrastructure (Ley 25.326), needs no extra service, and lets a
  booking and its reminder be enqueued in one transaction.
- **TanStack Form over React Hook Form.** Fits Start's server functions; one Zod
  schema validates on both sides.
- **Base UI under shadcn/ui, not Radix.** shadcn 4's CLI defaults to Base UI
  (`base-nova`); the bootstrap had taken the pre-4.0 Radix style `new-york` without
  a decision. Moving with seven components in the tree was cheap; later it would
  mean rewriting every `asChild` call site.
- **Nitro 3 is a beta** and is pinned to an exact version for that reason.

Governs: `package.json`, `vite.config.ts`, `components.json`, `src/components/ui/`
