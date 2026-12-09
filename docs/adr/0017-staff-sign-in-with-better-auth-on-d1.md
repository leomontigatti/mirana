# ADR-0017: Staff sign in with Better Auth, on a D1 database the Worker owns

Date: 2026-12-04. Decided in LEO-61 and the PRD LEO-68; supersedes ADR-0009 (Clerk).

Staff sign in with email and password on underthing's own `/ingresar` form, served by
Better Auth on the Worker (`/api/auth/*`). Clerk's sign-in screen had none of the app's
password fields or copy and showed some refusals in English (#144); its handshake on a
stale token needed the refreshed cookies forwarded on page loads (#147); and password
writes for one member could overlap at Clerk behind 15-second timeouts whose outcome was
unknown (LEO-34). With Better Auth, accounts and sessions live in our own storage, and
the ~90 ms password check that once ruled it out fits Workers Paid.

## Storage: one D1 database

One D1 database, `underthing-auth` (binding `AUTH_DB`), holds Better Auth's users,
accounts, sessions, verification records and rate-limit counters, through its Drizzle
adapter, with its own migrations (`src/server/auth-migrations/`). ADR-0008's objection
to D1, the tenant boundary in every query, does not apply to an auth directory: sign-in
has to find a user before it knows their organization.

## The organization lives on the user

Each user carries their organization's id as an additional field (`organizationId`),
which no input can set and the session exposes. The request-to-caller step takes the
organization from the verified session alone, never from anything the browser sends.
One email belongs to one organization, forever. The organization's object stays the
authority on who is an active member and with which roles: it authorizes every call
from its member table, and the roles and the starting-password hold live there only.
Staff are created by admins and by the setup script; there is no public sign-up.

`/api/auth/*` serves two of Better Auth's routes, a POST to `sign-in/email` and to
`sign-out`, and answers 404 to the rest. Every account change goes through the app's
server functions and the organization's object, whose rules Better Auth's own routes
would skip: changing a password past the printable-ASCII rule and the starting-password
hold, editing a user, revoking sessions, its admin plugin's routes.

## Sessions and revocation

Better Auth's defaults: 7 days, renewed daily while in use. A signed cookie cache of one
minute spares a D1 read on most calls, so a deleted session is refused within a minute,
as Clerk's token was. The cookie is `HttpOnly`, `Secure` and `SameSite=Lax`.

- Signing out deletes its own session.
- Deactivating a member, and an admin's reset of their starting password, delete every
  session of theirs, and the organization's object closes their live sockets at once on
  the access-changed code (ADR-0016).
- Changing your own password deletes your other sessions and keeps this one.

Every revocation goes through underthing's own code, so nothing re-checks open sockets
on a timer. A live socket from another site's page is refused by its `Origin`.

A sign-in or a sign-out loads the app afresh in the tab that made it and in every other
signed-in tab: what a tab holds in memory (the loader and query caches, the screen)
belongs to whoever was signed in before, so a full page load drops it all instead of
each cache being cleared by hand (`src/lib/session-change.ts`; carried over unchanged
from ADR-0009's 2026-11-18 amendment).

## Passwords and brute force

Underthing's own checks stay as LEO-50 left them (8 to 72 printable ASCII characters,
no spaces), and Better Auth's limits are set to the same. A new password found in a
known breach (Have I Been Pwned) is refused. Repeated sign-ins are held back in layers:

- Better Auth's rate limit on the sign-in route, counted in D1 per client address, read
  from `CF-Connecting-IP` only, since `X-Forwarded-For` is whatever the client sent;
- a Cloudflare WAF rate-limiting rule on the same route, which stops a flood before it
  reaches the Worker ([infrastructure.md](../operations/infrastructure.md));
- no per-account lockout, so nobody can lock a receptionist out by knowing her email.

There is no email of any kind: no forgot-password, no new-device code, no verification.
Resets are an admin's.

## Considered options

- **Clerk** (ADR-0009, now deleted): chosen when Better Auth's password check exceeded
  the free plan's CPU, kept on Workers Paid for its protections and to avoid a re-port,
  then dropped for the reasons above. Better Auth's Have I Been Pwned plugin covers the
  protection that was in use.
- **A global Durable Object as the user directory**: every password hash would queue in
  the one object, where the stateless Worker runs them side by side, and Better Auth
  supports D1 out of the box, with read replicas for session reads.
- **Accounts in each organization's object, with a global email index**: two writes to
  keep in sync for every account.

Governs: `src/server/auth.ts`, `src/server/caller.ts`, `src/organization/accounts.ts`, `src/server/sign-in.functions.ts`, `src/lib/session-change.ts`, `signInRateLimit`, `organizationId`
