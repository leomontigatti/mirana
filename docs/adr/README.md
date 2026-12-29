# Architecture Decisions

Read ADRs selectively: start with the topic that matches the change. Format and
when to write one: the shared `domain-modeling` skill's `ADR-FORMAT.md`.

`docs/adr/*.md` is decisions in force only. A superseded ADR is deleted in the change
that supersedes it, and git keeps the record: ADR-0002 (tenancy, RLS and database
connections) and ADR-0004 (the `rubens` Postgres schema), both superseded by ADR-0008,
are gone that way.

An ADR ends on a `Governs:` line naming the code it shapes, and the skill's
`scripts/anchors.py` lists each one whose anchor has left the code. ADR-0005 (clinical
notes) carries none yet: nothing it decides is built. ADR-0012 (the WhatsApp directory)
carries none either: its code moved to underthing (ADR-0019), which has no ADRs of its own. ADR-0007 (a
handoff carries the patient's own words to Telegram), superseded by ADR-0015 before any
of it was built, is gone the same way.

## By topic

- Stack and tooling: `0001-stack.md`
- Building and deploying the Worker (`cloudflare.config.ts`, `cf`): `0021-the-worker-builds-with-the-vite-plugin-2-and-deploys-with-cf.md`
- Scheduling: `0003-scheduling-and-clinical-records.md`
- Clinical records: `0005-versioned-clinical-notes.md`, with the audit rules in
  `0003-scheduling-and-clinical-records.md`
- Who sees a patient, their record and the calendar (editors, admins):
  `0022-a-patient-is-seen-by-their-editors.md`
- Hosting on Cloudflare Workers, the organization's Durable Object, jobs, encryption:
  `0008-cloudflare-workers-one-object-per-organization.md`
- Staff sign-in: `0017-staff-sign-in-with-better-auth-on-d1.md`
- The product's name, and underthing as the WhatsApp channel: `0018-product-named-mirana-underthing-the-channel.md`
- How mirana and underthing talk (service binding, typed events, synchronous delivery): `0019-the-channel-contract-between-mirana-and-underthing.md`
- WhatsApp and the assistant: `0010-whatsapp-cloud-api-number-per-organization.md`
  (the channel), `0012-whatsapp-directory-durable-object.md` (finding a number's
  organization), `0006-patient-assistant-on-whatsapp.md` (the model and proposals),
  `0013-reception-reads-every-conversation.md`
  (who reads a conversation), `0020-coexistence-the-practice-keeps-the-whatsapp-business-app.md`
  (the practice keeping the WhatsApp Business app), `0015-staff-answer-in-the-app-only.md` (no Telegram), `0014-reply-buttons-on-the-happy-path.md` (reply
  buttons read by code)
- Live updates, and why TanStack DB is not adopted: `0016-live-updates-by-signal.md`

## Decisions

- [ADR-0001: Application stack](./0001-stack.md) - TanStack Start on Vite+,
  Drizzle, shadcn/ui on Base UI; why each over its alternative. Its Postgres, pg-boss and
  Better Auth were amended away by ADR-0008; Better Auth is back with ADR-0017. Shared components
  on Vercel's UI SDK replace Base UI an area at a time; TanStack Hotkeys not adopted yet.
- [ADR-0021: The Worker builds with the Vite plugin 2 and deploys with `cf`](./0021-the-worker-builds-with-the-vite-plugin-2-and-deploys-with-cf.md) -
  `cloudflare.config.ts` is the one Worker configuration, for the build and the tests; the
  repo's `cf` deploys, sets secrets, applies D1 migrations and rolls back; Wrangler and
  `wrangler.jsonc` go. Secrets are declared by mode, so a production build cannot carry
  the dev sign-in.
- [ADR-0003: Scheduling integrity and clinical records](./0003-scheduling-and-clinical-records.md) -
  exclusion constraints and schedules against double booking; audited clinical
  records. Amended by ADR-0022: a record is read by the patient's editors and the admins.
- [ADR-0005: Clinical notes are versioned, files live on the server's disk](./0005-versioned-clinical-notes.md) -
  notes edited with every version kept instead of signed and amended. Its encryption and
  files sections are reversed by ADR-0008: clinical text and files are encrypted by the app,
  and files live in R2.
- [ADR-0022: A patient's details and record are seen by their editors; every practitioner sees the calendar](./0022-a-patient-is-seen-by-their-editors.md) -
  a patient belongs to the organization and keeps a list of the practitioners who see and
  change them, the one who registered them first; editors add, only admins remove; every
  practitioner sees each patient's name and document and the whole calendar, changing only
  their own appointments; admins see everything. Amends ADR-0003 and ADR-0013. Built
  except the clinical record's part, which waits for clinical notes.
- [ADR-0006: Patients talk to an assistant on the organization's WhatsApp number](./0006-patient-assistant-on-whatsapp.md) -
  the model interprets and Rubens decides through proposals; TanStack AI. Its channel
  (WAHA on the organization's own number) and pg-boss worker are superseded by ADR-0010.
- [ADR-0013: Reception reads every conversation; the clinical record stays with the practitioners](./0013-reception-reads-every-conversation.md) -
  reception and admins read every WhatsApp message, and the assistant hands to the
  practitioner only what needs one; amends #169's burst ruling. Amended by ADR-0022: the
  record stays with the patient's editors and the admins.
- [ADR-0008: Rubens runs on Cloudflare Workers, one Durable Object per organization](./0008-cloudflare-workers-one-object-per-organization.md) -
  each organization's data in its own SQLite object as the tenant boundary, booking
  rules and jobs in the object, app-level encryption of clinical data; supersedes
  ADR-0002 and ADR-0004. Amended to run on Workers Paid, since signed-in pages take
  more than the free plan's 10 ms of CPU.
- [ADR-0010: Each organization gets a new number on Meta's WhatsApp Cloud API](./0010-whatsapp-cloud-api-number-per-organization.md) -
  owned and paid for by the practice, onboarded through Embedded Signup with underthing as
  Tech Provider (ADR-0018); approved templates without buttons and the 24-hour window; the webhook
  stores into the organization's object, whose alarm runs the assistant; a full inbox in
  the app. Amended: a practice may keep the WhatsApp Business app instead (ADR-0020).
- [ADR-0012: A directory Durable Object finds the organization of a WhatsApp number](./0012-whatsapp-directory-durable-object.md) -
  the one object shared across organizations, mapping each connected number and account
  to its organization for the webhook; ids only; chosen over KV (eventually consistent)
  and D1 (a database for one table).
- [ADR-0015: Staff read and answer patients in the app only](./0015-staff-answer-in-the-app-only.md) -
  no Telegram: notifications, handoffs and people's replies live in the app; supersedes
  ADR-0007, none of which was built.
- [ADR-0016: Live updates are signals from the organization's object; TanStack DB is not adopted](./0016-live-updates-by-signal.md) -
  the object tells each signed-in browser which topic changed over a hibernating WebSocket, and the
  browser reads its queries again; no rows travel.
- [ADR-0014: Reply buttons on the happy path, read by code](./0014-reply-buttons-on-the-happy-path.md) -
  a reminder that asks to confirm, `turno_movido` and `reabrir_conversacion`
  carry buttons whose id code reads without a model call; the assistant's replies carry
  none, and free words still go to the model.
  Supersedes the no-buttons rule of ADR-0006 and ADR-0010.
- [ADR-0017: Staff sign in with Better Auth, on a D1 database the Worker owns](./0017-staff-sign-in-with-better-auth-on-d1.md) -
  email and password on mirana's own form; users, sessions and rate limits in one D1
  database; the organization on the user, the roles on the member row; revocation
  through our own code; a rate limit per address and a WAF rule, no lockout. Supersedes
  ADR-0009 (Clerk), rejected beside a global Durable Object and per-organization accounts.
- [ADR-0018: The product is named mirana; underthing becomes the WhatsApp channel](./0018-product-named-mirana-underthing-the-channel.md) -
  the dental app is mirana; underthing, the Meta app and its verified business, becomes a
  channel service in its own repository that any product uses, each connection a new
  Cloud API number or coexistence; split before the first practice and App Review.
  Supersedes ADR-0011.
- [ADR-0019: mirana and underthing talk over a service binding, in typed events delivered synchronously](./0019-the-channel-contract-between-mirana-and-underthing.md) -
  the product calls underthing for everything that touches Meta, named by its binding;
  underthing reads Meta's webhook into versioned typed events, coexistence's included, and
  hands them over synchronously so Meta's retries are the queue; patients' messages pass
  through and are not stored; the `underthing` repository becomes a workspace with
  `site/`, `channel/` and `contract/`.
- [ADR-0020: A practice may keep the WhatsApp Business app on its number; a reply typed on the phone holds the conversation](./0020-coexistence-the-practice-keeps-the-whatsapp-business-app.md) -
  coexistence beside a new number, for the cost; an echo holds the conversation for the
  phone and closes only reception's handoff; conversations found by WhatsApp user id or
  phone, patients by phone only; no history or contacts kept. Amends ADR-0010.
