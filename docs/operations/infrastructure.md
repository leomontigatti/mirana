# Production infrastructure

What production needs, how to deploy it, and what is still open. Items marked **TBD**
have no value and must not be guessed at.

## Shape

One Cloudflare Worker, `mirana` (`cloudflare.config.ts`), at <https://app.rubenssalud.com.ar>,
a custom domain in the `rubenssalud.com.ar` zone with no `workers.dev` address, on Workers Paid, US$5/month
([ADR-0008](../adr/0008-cloudflare-workers-one-object-per-organization.md)). It serves
the app and holds one SQLite-backed Durable Object per organization (`ORGANIZATION`,
class `Organization`), which keeps all of that organization's data and applies its own
migrations when it starts. Staff sign in with Better Auth on the Worker, with their
accounts and sessions in the `mirana-auth` D1 database (binding `AUTH_DB`)
([ADR-0017](../adr/0017-staff-sign-in-with-better-auth-on-d1.md)). There is no Clerk
application or other sign-in vendor, and no server or container to run.

Everything that touches Meta goes through underthing's channel, the Worker
`underthing-channel` at `channel.underthing.dev`
([ADR-0019](../adr/0019-the-channel-contract-between-mirana-and-underthing.md)): mirana
calls it through the `CHANNEL` service binding (entrypoint `WhatsappChannel`, props
`{ "product": "mirana", "contractVersion": 1 }`), and it delivers Meta's events to mirana's
`ChannelProduct` entrypoint (`src/server/channel-delivery.ts`) through its own binding
`PRODUCT_MIRANA`. The channel holds the Meta app's secret, the webhook, each practice's
token and the directory of numbers; mirana holds no Meta setting or secret. How the
channel deploys is in underthing's README § The channel.

Deploys are manual: a person runs them from a checkout of `main`. Pushing to `main`
deploys nothing.

Agents reach Cloudflare through the repo's `cf` (`pnpm exec cf`, pinned in
`devDependencies`) for everything `cloudflare.config.ts` describes: deploys, secrets, D1
migrations, rollbacks, `cf observability tail --worker mirana` for logs
([ADR-0021](../adr/0021-the-worker-builds-with-the-vite-plugin-2-and-deploys-with-cf.md)). For zone
work outside it, such as DNS or the rate-limiting rule below, they use the `cf` CLI. The
`cloudflare` MCP server is only for reading. The operator's `infra` repo, README
§ Cloudflare, says which tool does what across projects.

## Status

Deployed as `mirana` at `app.rubenssalud.com.ar`, beside underthing's channel at
`channel.underthing.dev`, with one organization, `rubens` ("Ruben's"), and no real
patient data yet. The move (§ Moving to the Worker mirana) was done on 2026-12-11 and
the old Worker `underthing` deleted; step 9's last two checks passed later: removing the
app from the test business on 2026-12-16 (underthing#18), and coexistence on 2026-12-21.
Meta's App Review passed on 2026-12-16, so a number that meets Meta's requirements can
connect in either mode.
Still TBD:

- Backups of the objects' storage beyond Cloudflare's own (below).
- Alerting channel and who receives it.

Counsel confirmed on 2026-11-05 that the data may be stored in the United States, where
Cloudflare creates the objects today (ADR-0008). The AAIP registration and patient
consent are still to be done before real patient data goes in, and so is the wipe of the
test data (§ Before real patient data).

## The auth database

One D1 database per environment, `mirana-auth`, holds Better Auth's users,
accounts, sessions and rate-limit counters (`src/server/auth.ts`). Production's exists,
and its id is `authDatabaseId` in `cloudflare.config.ts`. A new account or environment
creates its own with `pnpm exec cf d1 create --name mirana-auth` and puts the id it
prints there. Apply the migrations (`src/server/auth-migrations/`) before the deploy
that needs them:
`pnpm exec cf d1 migrations apply <its id> --dir src/server/auth-migrations` (remote unless
`--local`).

The database was `underthing-auth` until 2026-12-11. D1 cannot rename a database, so
`mirana-auth` was created, given the migrations, and loaded with the old one's rows,
users first because the other tables reference them, which kept every id and session.
Before the deploy that switched the binding, `mirana-auth`'s `user`, `account`,
`session` and `verification` rows were saved. After it, `underthing-auth` was compared
with that saved copy, not with the live `mirana-auth`; nothing had been written in
between, so nothing was carried over. An existing session still signed in, and
`underthing-auth` was deleted. A later move like it: carry the gap's writes one way,
from the old database against the saved copy, deletions included, and keep the new
database's row where both changed.

Passwords: mirana's own checks (`src/lib/password-change.ts`) and Better Auth's
limits are both 8 to 72; change them together. A password in a known breach is refused
(Have I Been Pwned).

## Worker secrets

Set with `pnpm exec cf workers secrets update <NAME> --worker mirana --type secret_text`,
with the value on standard input, never as `--text` on the command line where the shell's
history keeps it; it deploys a new version with it. Delete one with
`pnpm exec cf workers secrets delete <NAME> --worker mirana`. Never in
`cloudflare.config.ts`, the repository or a `.env` that is committed.

`cloudflare.config.ts` declares `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` and
`ORGANIZATION_ENCRYPTION_KEY` for the production build, so a deploy fails while one is
not set. `SETUP_SECRET` and `ANTHROPIC_API_KEY` are optional and not declared for it: a
declared secret is required. A secret set on the Worker stays across deploys either way.

| Secret                        | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `BETTER_AUTH_SECRET`          | Signs Better Auth's session cookies and picks its sign-in, with staff accounts in the `mirana-auth` D1 database (`src/server/auth.ts`). Without it a deployed Worker refuses every request (`src/server/caller.ts`).                                                                                                                                                                                                                                                                                                                 |
| `BETTER_AUTH_URL`             | The app's full address, scheme included: `https://app.rubenssalud.com.ar`. Better Auth's base URL, the one origin its check lets a browser sign in from. A value without its scheme breaks every sign-in, and `http://` refuses the app's own. Not secret, but set this way so dev and tests, which run on other addresses, never see it. Without it Better Auth takes each request's address and logs that the base URL is not set.                                                                                                 |
| `SETUP_SECRET`                | Lets `pnpm setup:organization` create an organization. Without it `/api/setup` answers 404. Remove it when no setup is pending.                                                                                                                                                                                                                                                                                                                                                                                                      |
| `ORGANIZATION_ENCRYPTION_KEY` | 32 random bytes in base64 (`openssl rand -base64 32`). Each organization's key is derived from it and the organization's id (`src/organization/encryption.ts`), and seals what the app encrypts: today, the elements of Meta's events mirana could not store, kept 30 days for a person to redrive (`src/organization/rejected-webhook-events.ts`). Without it a delivery holding one is refused, and the channel and Meta send it again until the key is set. Never rotate it by replacing it: what it sealed would no longer open. |
| `ANTHROPIC_API_KEY`           | The patient assistant's key for Claude Haiku 5.5 (`src/organization/assistant-model.ts`). Without it patients' messages are stored unjudged, the inbox withholds them, the assistant answers nobody, and a template's `Revisar` says the assistant is unavailable.                                                                                                                                                                                                                                                                   |

No Meta name is set on mirana's Worker: the Meta app's id and secret, Embedded Signup's
configuration, the webhook's verify token and every practice's token are the channel's.
A practice connects its number from the WhatsApp `Configuración`'s `Conectar número`,
which the channel finishes; mirana keeps a copy of the connection the channel answered
(`src/organization/whatsapp-connection.ts`). Meta's App Review passed on 2026-12-16: the
app is live, with advanced access to `whatsapp_business_messaging` and
`whatsapp_business_management`, which makes it a Tech Provider. So a practice, a real one
included, can connect as `Un número nuevo` or as `El número de la app de WhatsApp Business`
(coexistence), which Meta offers only to a Tech Provider or Solution Partner, when its
number meets Meta's own conditions, such as a recent enough Business app
([Onboard WhatsApp Business app users](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users),
§ Requirements). A coexistence signup for a test number in the test business completed on
2026-12-21 (§ Moving to the Worker mirana, step 9). Should the app lose that access,
Meta's signup refuses a coexistence number again, saying the partner's app is not set up
to connect WhatsApp Business app numbers.

Voice notes are transcribed with Whisper (`@cf/openai/whisper-large-v3-turbo`) on
Workers AI, through the `AI` binding in `cloudflare.config.ts`
(`src/organization/transcription.ts`): no key, billed to the Cloudflare account by
the minute of audio. Workers AI needs the account's Workers Paid plan.

## Worker settings

Plain text, not secrets: `cloudflare.config.ts` declares them for the deployed Worker, and a deploy applies them; the dev server and the browser suite read them from the environment.

- `WHATSAPP_ENABLED`: only `"true"` switches WhatsApp on (`src/lib/whatsapp-switch.ts`);
  unset or anything else is off. **v1 deploys it `"false"`** (docs/domain/README.md: v1
  ships without WhatsApp). Off, the inbox, conversations, WhatsApp's settings and
  templates and the notifications redirect to the calendar, their menu entries and the
  patient's WhatsApp marks and actions are hidden, as are the WhatsApp fields of the
  medical service and guardian forms, whose stored values a save keeps; the
  organization's object queues no message to a patient and sends none it held from
  before. The dev server
  (`.env.example`), the browser suite (`playwright.config.ts`) and the Workers tests
  (`vite.config.ts`) set it `"true"`; the `workers-whatsapp-off` project runs a file with it off.
  As of 2026-12-21, production runs version `86cca9a4`, deployed 2026-12-20 at 11:52 UTC,
  which predates the switch (#661): WhatsApp is on in production until the next deploy,
  which applies `"false"`. Drop this note after that deploy.

`DEV_SIGN_IN` is never set on a deployed Worker: it would let anyone sign in as any
member.

## Brute-force limits on sign-in

Two layers stand against password guessing at `/ingresar`, and there is no per-account
lockout: anyone who knew a receptionist's email could otherwise lock her out.

- **The app's own limit.** Better Auth counts sign-in attempts per client address,
  10 a minute (`signInRateLimit` in `src/server/auth.ts`), in the `rate_limit` table of the
  `mirana-auth` D1 database: Worker isolates share no memory. The address is
  Cloudflare's `CF-Connecting-IP` only; `X-Forwarded-For` is whatever the client sent. An
  attempt over the limit is answered 429 and the form says
  `Demasiados intentos. Esperá un minuto y probá de nuevo.` A clinic's staff behind one
  router share an address, and so share the 10.
- **Cloudflare's rate-limiting rule**, which stops a flood before it reaches the Worker. It
  is set by hand in the dashboard of the zone that serves the app: it is in place in
  `underthing.dev`, and the move to `mirana` sets it again in `rubenssalud.com.ar`. Rules
  belong to a zone, and none run on `workers.dev`. So `cloudflare.config.ts` serves the
  Worker on its custom domain only (`workers_dev: false`), or that address would be a way
  around the rule.

To set the rule, in the zone that serves the app:

1. **Security → WAF → Rate limiting rules → Create rule**, named `Sign-in flood`.
2. **If incoming requests match**: _URI Path_ _equals_ `/api/auth/sign-in/email`, the one
   path every sign-in posts to (`src/lib/password-sign-in.ts`). The expression reads
   `(http.request.uri.path eq "/api/auth/sign-in/email")`.
3. **With the same characteristics**: _IP_, the only one the Free and Pro plans offer.
4. **When rate exceeds**: 20 requests per 10 seconds, the Free plan's only period. That is
   well above the app's own 10 a minute, so the rule only meets floods.
5. **Then take action**: _Block_, for 10 seconds on Free, or 10 minutes where the plan
   allows it.
6. **Deploy**.

Check it from a shell, with thirty bad sign-ins in a row:

```sh
for attempt in $(seq 30); do
  curl -s -o /dev/null -w '%{http_code}\n' -X POST https://app.rubenssalud.com.ar/api/auth/sign-in/email \
    -H 'content-type: application/json' -H 'origin: https://app.rubenssalud.com.ar' \
    -d '{"email":"nobody@example.com","password":"x"}'
done
```

The first ten are answered 401 and the rest 429, and **Security → Events** lists the
rule's blocks.

## Deploy

From a clean checkout of the commit to deploy, with `pnpm install` done:

1. **Sign in to Cloudflare**: `pnpm exec cf auth login`, as the account that owns the
   Worker. `cf` keeps its own credentials.
2. **Check before deploying** an existing Worker, in this order, and stop on any mismatch:
   - `pnpm exec cf durable-objects namespaces list --per-page 1000` shows `Organization` as
     `mirana`'s only namespace, with `use_sqlite: true`: what `exports` declares, and what
     keeps its objects. Note its id. This comes first: setting a secret below deploys a
     new version.
   - `pnpm exec cf workers secrets list --worker mirana` lists `BETTER_AUTH_SECRET`,
     `BETTER_AUTH_URL` and `ORGANIZATION_ENCRYPTION_KEY`, which `cloudflare.config.ts`
     requires. One missing is set with `cf workers secrets update` (above), or the
     deploy fails.
3. **Build, check, then deploy that build** (`.cloudflare/output`):

   ```sh
   sh scripts/test-lock.sh sh -c 'pnpm build &&
     pnpm exec cf deploy --prebuilt --mode production --dry-run &&
     pnpm exec cf deploy --prebuilt --mode production'
   ```

   A browser run in the same checkout replaces the build. The lock keeps one out until the
   upload ends, and with the mode `cf` refuses a build made for another: never leave either
   out. The build is a step of its own because `cf deploy --mode` cannot run `vp build`
   itself, and `&&` keeps a failed one from uploading an older build. The dry run checks the
   upload without sending it; it cannot show what Cloudflare does with the objects.

   Afterwards the `Organization` namespace keeps the id noted in step 2. A different id
   means the objects were not carried over: stop, deploy nothing more, and take it to the owner; a rollback
   serves old code but does not bring a namespace back. A new Worker's first deploy
   creates the Worker, the `ORGANIZATION` binding and the object class (`exports` in
   `cloudflare.config.ts`), and needs the three required secrets with it, since none
   can be set on a Worker that does not exist yet: put them in a `.env`-style file
   outside the checkout (`BETTER_AUTH_SECRET` from `openssl rand -base64 32`,
   `BETTER_AUTH_URL` the app's address, `ORGANIZATION_ENCRYPTION_KEY` from
   `openssl rand -base64 32`), and deploy with none of the three in the shell, since a
   value there overrides the file's:

   ```sh
   env -u BETTER_AUTH_SECRET -u BETTER_AUTH_URL -u ORGANIZATION_ENCRYPTION_KEY \
     sh scripts/test-lock.sh sh -c 'pnpm build &&
     pnpm exec cf deploy --prebuilt --mode production --dry-run --secrets-file "$1" &&
     pnpm exec cf deploy --prebuilt --mode production --secrets-file "$1"' sh <path>
   ```

   Delete the file after.
   A deploy needs underthing's channel deployed, which the `CHANNEL` binding names; the
   one deploy before the channel existed was the move's (below).

4. **Set the optional secrets** (above) when needed, with `cf workers secrets update`:
   `SETUP_SECRET` when an organization is to be created, `ANTHROPIC_API_KEY` for the
   assistant. `ORGANIZATION_ENCRYPTION_KEY` is never replaced (§ Worker secrets).
5. **Create the organization**, its office and its first admin:

   ```sh
   SETUP_SECRET=<the value set above> pnpm setup:organization --url https://<worker url> \
     --organization "<name>" --office "<office name>" --address "<office address>" \
     --name "<admin name>" --email <admin email> --password <starting password>
   ```

   The organization's id is its name's slug (`Ruben's` becomes `ruben-s`); pass
   `--id <id>` for another. The office is created with the organization. The admin is created in the auth database and in
   the organization's member table, and must
   replace the starting password at first sign-in. A second run for the same
   organization changes nothing and says so. Then
   `pnpm exec cf workers secrets delete SETUP_SECRET --worker mirana`.

6. **Check it**: sign in at `<BETTER_AUTH_URL>/ingresar` as the admin.

A later deploy applies the auth database's migrations first, which nothing applies on
its own (it does nothing when none is new):
`pnpm exec cf d1 migrations apply <its id> --dir src/server/auth-migrations`; then steps 2, 3
and 6. An
object's schema change ships with its migration, which each object applies on its next
start; a migration on `main` is never edited.

Rollback: `pnpm exec cf workers versions list --worker mirana` lists the versions, then
`pnpm exec cf workers deployments create --worker mirana --strategy percentage --versions
'[{"version_id":"<previous>","percentage":100}]'` serves the previous one; the dashboard's
**Deployments** offers the same. `cf` has no `rollback` command. It refuses a version from
before a secret changed unless given `--bypass-deployment-checks`: each version carries
the secrets it was deployed with, so that one brings back the old value. A class created, deleted or renamed in `exports` is not undone by
a rollback (ADR-0021). An object
that already ran a newer migration keeps its schema, so a rollback is only safe when
the migration was additive. Never roll back past the deploy that moved the auth database
to `mirana-auth` (§ The auth database): the older version binds `underthing-auth`,
which is deleted.

## Moving to the Worker mirana

Done on 2026-12-11, and step 9's last checks on 2026-12-16 and 2026-12-21; kept as the
record of how, and for step 4, which § Before real patient data reuses. Its commands are Wrangler's, as
run then; today's are in § Deploy and § Worker secrets (ADR-0021). The cut-over from the Worker
`underthing`, which calls Meta itself, to the Worker `mirana` beside underthing's
channel (ADR-0019 § Consequences; underthing's README § The channel, whose steps 2, 3,
5 and 6 are the channel's). The two Workers bind each
other, so the order matters. Each step needs the owner's go-ahead. The channel's
directory starts empty, which is safe while no practice has a number connected
(ADR-0018): a number connected before the move signs up again through the channel
before Meta's callback moves (step 8).

`mirana` is a new Worker: its Durable Objects start empty, so the organization is set
up again; the auth database is the same, so staff keep their accounts. There is no real
patient data to carry over.

1. **The zone.** `rubenssalud.com.ar` must be a zone on the Cloudflare account, so the
   deploy can attach `app.rubenssalud.com.ar` as the Worker's custom domain, which
   creates its DNS record. Read `~/.t3/projects/infra/README.md` and `AGENTS.md` first.
2. **Deploy mirana without its channel binding.** From a clean checkout of `main` (on
   contract 1.1, which the channel requires): leave the `services` block out of
   `wrangler.jsonc` for this one deploy, without committing the change, then
   `pnpm build` and `pnpm exec wrangler deploy`. This creates the Worker `mirana`,
   exporting `ChannelProduct`, at `app.rubenssalud.com.ar`. Its migrations create the
   `Organization` class (`v1`) and create, then delete, the old directory's class
   (`v2`, `v3`). Put the `services` block back.
3. **Its secrets**, on the new Worker (`pnpm exec wrangler secret put <NAME>`):
   `BETTER_AUTH_SECRET` (the same value as on `underthing`, or a new one, which signs
   everyone out), `ORGANIZATION_ENCRYPTION_KEY` (`openssl rand -base64 32`: nothing
   sealed with the old one moves), `ANTHROPIC_API_KEY`, and `SETUP_SECRET` for the next
   step. No Meta name.
4. **Set up `rubens` again**: § Deploy step 5 with `--url https://app.rubenssalud.com.ar
   --id rubens`, the same admin email, and a new starting password. The admin's account
   in `mirana-auth` is adopted, as it belongs to `rubens` and the new object has no
   member yet (`src/organization/staff.ts`); add the other staff again the same way, from
   `Personal`. Then delete `SETUP_SECRET`.
5. **The sign-in rule** (§ Brute-force limits) in the `rubenssalud.com.ar` zone, and its
   check against the new address.
6. **The channel**: underthing's README § The channel, steps 2 and 3 (its secrets file
   and its deploy, which binds `mirana`).
7. **Bind mirana to the channel**: with `wrangler.jsonc` as committed, `pnpm build` and
   `pnpm exec wrangler deploy`.
8. **Meta's dashboard**: underthing's README § The channel, step 5 (the channel's
   webhook and deauthorize callbacks, and `app.rubenssalud.com.ar` in the JavaScript
   SDK's allowed domains, since mirana's page launches Embedded Signup).
9. **Check it**: sign in at `https://app.rubenssalud.com.ar/ingresar` as the admin;
   connect a test number from WhatsApp `Configuración` as `Un número nuevo` and check that
   a message reaches it, that a patient's reply shows in `Conversaciones`, and that
   removing the app from the test business disconnects the number in `Configuración` (the
   channel's step 6). Then, with that number disconnected, connect a test WhatsApp
   Business app's number as `El número de la app de WhatsApp Business` (coexistence needs
   App Review passed, § Worker secrets): check that a reply typed on that phone shows in
   its conversation and holds it. Step 10 does not wait for these checks.

   All passed. The removal, on 2026-12-16 (underthing#18): removing the app from the test
   business's `Configuración del negocio` › `Integraciones` › `Apps conectadas` showed the
   number `Desconectado` in `Configuración`; removing it from a person's own Facebook
   settings does not, as Meta keeps the token working. Coexistence, on 2026-12-21: the
   signup completed in coexistence mode and Meta took both syncs; a patient's message
   reached `Conversaciones`; a reply typed on the phone arrived as an echo and showed as
   `Desde WhatsApp`; a reply sent from the inbox reached the patient and was mirrored onto
   the phone; and the echo held the conversation, which showed `Respondida desde WhatsApp`
   under `Quién responde`, with `Devolver al asistente`.

10. **Retire the old Worker** once nothing reaches it: `pnpm exec wrangler delete --name
    underthing`, then check in the dashboard that the Worker and its Durable Object
    namespaces are gone. Its Meta secrets go with it; the D1 database stays.

To remove a deployed copy (a test or measurement deploy):
`pnpm exec cf workers delete <its name>`. Check in Cloudflare's dashboard that the Worker and its
Durable Object namespace are gone, and delete that copy's D1 database if it had its own.

## Before real patient data

The App Review recordings (#295) use test patients and test numbers, and mirana deletes
no patient and no conversation ([patients.md](../domain/patients.md#never-deleted), #588).
App Review passed on 2026-12-16; before the first real patient is registered, the test
data goes with a wipe, which needs the owner's go-ahead:

1. Disconnect every test number from WhatsApp `Configuración`, so the channel's
   directory keeps none of them. Do this before the deploy that turns WhatsApp off:
   with `WHATSAPP_ENABLED` not `"true"` (§ Worker settings) the page redirects to the
   calendar. Once that deploy is out, how to disconnect them is settled with the owner:
   a deploy turning WhatsApp back on also restarts the object's WhatsApp jobs, which may
   send what is due to a test number still connected.
2. Empty `rubens`'s object: patients, appointments, conversations, notifications, the
   audit log and the rejected events all go. How it is emptied is settled with the
   owner when it runs; nothing in the app does it.
3. Set `rubens` up again as in § Moving to the Worker mirana, step 4. `mirana-auth`
   stays, so staff keep their accounts.

## CPU

Workers Paid allows 30 s of CPU per request by default, configurable up to 5 minutes,
and includes 10 million requests and 30 million CPU ms a month; beyond that, US$0.30 per
million requests and US$0.02 per million CPU ms (ADR-0008). Watch a deploy's CPU in the
Worker's metrics on Cloudflare's dashboard (`observability` is on in `cloudflare.config.ts`).

Measured deployed on 2026-11-06, a signed-in page takes about 20–30 ms of CPU (the agenda
week a median 20–21 ms, a plain page 29 ms, 91 ms at most), and a server-function call
about 2 ms. That is over the free plan's 10 ms, which is why mirana is on Paid. #143 has
the measurements and how to take them again.

## Backups

Cloudflare keeps a SQLite-backed object's storage with point-in-time recovery for the
last 30 days. Whether that is enough, or the objects also export to storage of our own,
and the restore drill, are **TBD**. Clinical records are kept at least ten years
(ADR-0003), so retention is a legal question, not only an operational one. A backup
nobody has restored is a hope, not a backup.

## Logs, errors and alerts

No patient data in logs, error messages or alerts. That covers names, phone numbers,
appointment times, notes and anything else identifying. Concretely:

- do not log request or response bodies on the server path;
- thrown error messages name the failure, never the record;
- Workers logs (`observability` in `cloudflare.config.ts`) are kept by Cloudflare: treat them
  as containing no patient data by construction, not by filtering.

Staff identities (names, emails, password hashes) live in the `mirana-auth` D1
database; patients have no accounts, so no patient data is in it.
