# ADR-0016: Live updates are signals from the organization's object; TanStack DB is not adopted

Date: 2026-12-03 (LEO-63). Decided in the thread "Evaluate TanStack DB and Query fit", from the spike
branch `prototype/tanstack-db-calendar`.

A screen was fresh when it loaded and after its own save, and stale otherwise, in a clinic where
several people share one calendar and one WhatsApp number. The organization's object now tells each
signed-in member's browser that something changed, and the browser reads its data again through the
server functions it already uses.

- **Signals, not rows.** The channel carries topic names only: `calendar`, `inbox`, `notifications`,
  `toReschedule` (`src/lib/live-updates.ts`). No ids, no patient data, no per-week or
  per-conversation topic. A finer topic that names a conversation would tell a practitioner about one
  they may not read (ADR-0013); every read still goes through a server function and the object's
  `as()`, so what a member reads is decided as before.
- **The object owns the channel.** A browser opens one WebSocket per tab to `/api/live`. The Worker
  resolves the caller from the session as the step in front of every server function does, sets the
  member's id on the request itself, and hands the upgrade to that organization's object, which authorizes
  the member as a server function does (active, and not holding a starting password) before it
  accepts (`src/server/live-socket.ts`, `LiveChannel`). Sockets use the
  Durable Object WebSocket Hibernation API, so an idle open socket neither stays in memory nor bills
  duration. The socket outlives Clerk's short-lived session token: the token is checked at the
  upgrade only, and access is kept honest by closing a member's sockets when they are deactivated, must change
  their password or their roles change. The browser reconnects with backoff, and at once after the
  member's own password change (`liveReconnectEvent`).
- **Topics are collected where the object already knows a call wrote.** `openDatabase` reports the
  tables a committed transaction wrote, or a statement run outside any (the alarm's hold returns),
  which `src/organization/live-topics.ts` maps to topics; a rolled-back transaction, or a nested
  `database.transaction` that rolled back, reports none. A signal may name a table for a statement
  that then failed (the logger sees a statement before it runs, and a `tx.transaction` shares its
  outer's set): a screen then reads again for nothing, never the reverse. The runtime sends the collected topics once the call's work
  has returned (`armingOnWrite`) and after the alarm's jobs have run, so the outbox, the assistant's
  turns and the WhatsApp webhook signal without any of them doing so. A topic is derived from tables
  rather than named by each module, since `toReschedule` depends on schedules, closures, time off and
  members as much as on appointments, and a module that forgot to name one would leave a screen stale
  without a sign. Every table of the organization's schema is classified: in a topic's list in
  `live-topics.ts`, or in `silentTables` for the tables no live query reads. `live-topics.test.ts`
  fails for a table in neither, so adding a table asks someone to decide. The tables come from the SQL Drizzle logs, read by a pattern: a Drizzle upgrade that
  changes its shape fails `database.workers.test.ts`.
- **The bell signals on a write to `notification` or `handoff` only.** A notification's text also joins the
  appointment, patient and template it speaks of, but the row is written when the thing it reports
  happens, so the count and the list change with it. A handoff's notification also says what became
  of its handoff since (a held reply dropped), which no write to its row reports, so `handoff`
  signals it too. A later rename of a patient or template leaves an
  open list with the old name until the next signal or reconnect: cosmetic, and cheaper than the bell
  re-reading on every booking.
- **One hook in the signed-in shell** (`useLiveUpdates`) opens the socket, reconnects with backoff, and
  invalidates the queries whose key starts with the signalled topic. A connection that opens, and a
  hidden tab that shows, invalidate every live query, since signals may have been missed.
- **Live screens read through TanStack Query**: the loader ensures the query so the first render is
  served by the server, and the component reads it. Keys are
  `[<topic>, organizationId, userId, ...]`. A save through the shared form actions invalidates the live
  queries as well as the router, in one place: `useRefresh` (`src/hooks/use-refresh.ts`) invalidates both, and
  a lint rule rejects a bare `router.invalidate()` anywhere else. The sidebar's to-reschedule count is also fresh for a minute only: an
  appointment leaves that list when its start passes, with no write and so no signal, so a
  navigation after a minute reads it again. The appointment dialog follows the live week card and
  closes when the card leaves the week, so it never offers an action on a status another member changed.
- **No model check.** The channel reads nothing back, writes no row, adds no actor to the outbox,
  turn-claim, late-reply or hold rows, and adds no `await` between a check and the write it guards. A
  change that breaks one of these needs the verification again
  ([review.md](../agents/review.md#formal-verification)).

## Amended 2026-12-04: Better Auth's sessions

Clerk is gone ([ADR-0017](./0017-staff-sign-in-with-better-auth-on-d1.md)): the upgrade
checks the member's Better Auth session, and the socket outlives that session as it
outlived Clerk's token. A deactivation and an admin's reset of the starting password also
end every session of the member, so nothing re-checks an open socket on a timer. An
upgrade whose `Origin` is not the app's own is refused, since the browser sends the
member's cookies with another site's socket too. The upgrade passes on no renewed session
cookie, which a socket's response cannot carry; the next server function call renews it.

## Amended 2026-12-20: the patient's page

A fifth topic, `patientPage`, signals on a write to `patient_editor`, and the patient's page reads
through a live query on it (`src/routes/_app/pacientes/-patient-page-query.ts`). Who edits a
patient decides whether a member sees them in full (ADR-0022), so an editor an admin removes
sees the page drop to the patient's identity without reloading it. The signal names no patient:
every open patient page reads again, which an editors list's rare changes keep cheap.

## Considered options

- **TanStack DB** (collections and live queries over the calendar). The spike found about twenty times
  the code for the calendar, with the same invalidation still needed, and a pre-1.0 store beside the
  server functions that already authorize each read. Not adopted; ADR-0001 says so.
- **Rows in the signal.** Less to read again, but the channel would then carry patient data and
  decide who may see which row, which the object's reads already do.
- **Polling.** Seconds of staleness against the object's reads, and an open tab that bills the object
  all day.

Governs: `src/organization/live-channel.ts`, `LiveChannel`, `src/server/live-socket.ts`, `useLiveUpdates`, `liveTopics`
