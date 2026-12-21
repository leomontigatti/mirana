# ADR-0018: The product is named mirana; underthing becomes the WhatsApp channel

**Status**: accepted; built. The rename is done, and the channel moved to `underthing` on
2026-12-11 ([infrastructure.md](../operations/infrastructure.md#moving-to-the-worker-mirana)),
so the old names and Meta's callback at `app.underthing.dev` in § Consequences are gone.
Supersedes ADR-0011 (the product named underthing).

Date: 2026-12-09. Decided with the business owner.

The dental practice app is **mirana**, and its repository and T3 project are
`mirana`. **underthing** stops being a product's name: it is the owner's business, the
site at underthing.dev, and the Meta app and business portfolio named "Underthing",
which passed business verification and will hold Meta's Tech Provider status. A second
product may come, one whose customers keep the WhatsApp Business app on their number
(coexistence). Coexistence is a per-customer choice at Embedded Signup, on the same Meta
app, and App Review approves the app's permissions, not each product. So one app, its
review written for a WhatsApp channel and not for a dental assistant, can serve both
products, and underthing is that channel.

The Meta "Mirana" business portfolio has nothing to do with this product. Nothing is
linked to it.

## The split

The channel moves to the `underthing` repository, beside the site, as its own Worker on
underthing.dev. It holds:

- the Meta app: Embedded Signup, its webhook (the signature check included) and the
  Graph API;
- each connection, its customer's sealed token and PIN, and its **mode**: a new number on
  the Cloud API, or coexistence. The mode decides whether the number is registered,
  whether contacts and history are synced in the 24 hours after signup, and how the
  customer leaves;
- the routing of each webhook event, by WhatsApp account, to its product and that
  product's customer.

mirana keeps the assistant and its rules, the inbox and handoffs, reminders, the 24-hour
window and which template to send, and everything clinical. It asks underthing to send
and is told of events, through a service binding: both Workers are on one Cloudflare
account ([ADR-0019](./0019-the-channel-contract-between-mirana-and-underthing.md) is that
contract). mirana itself still uses no coexistence: ADR-0010 holds for it. (Amended
2026-12-10: no longer so. mirana will offer coexistence too, decided with the business
owner; what it changes in mirana is [ADR-0020](./0020-coexistence-the-practice-keeps-the-whatsapp-business-app.md),
and the channel's side is in ADR-0019.)

The split happens before the first practice connects a number, while no connection
carries real data, and before App Review is submitted, so the review shows the setup that
stays.

## Considered options

- **Keep the channel in this repository behind a module boundary**, until a second
  product exists. One deploy and no contract to version, but Meta's webhook, privacy and
  data-deletion addresses are on underthing.dev, and moving each practice's sealed token
  later is a migration of live credentials.
- **One Meta app per product.** Simpler code, but each product goes through App Review
  again.
- **Keep the name underthing for the product** (ADR-0011): the product would carry the
  name of the channel every product uses.

## Consequences

- Until the move, the deployed Worker, its D1 database and its address keep the old
  names: Worker `underthing`, database `underthing-auth`, <https://app.underthing.dev>,
  which is also Meta's webhook callback today. `cloudflare.config.ts` names what is deployed.
  mirana's own address will be `app.rubenssalud.com.ar`; renaming a Worker means
  deploying a new one, with its secrets set and the test organization created again.
- The ADRs before ADR-0011 say "Rubens" for this product, as they were written; read it
  as mirana, except where ADR-0010 makes Rubens the Tech Provider that applies for App
  Review and onboards practices: that is underthing. Rubens (Ruben's) is the first
  customer's brand, never the product's name.
- ADR-0012 to ADR-0017 say "underthing" for this product, as they were written; read it
  as mirana.
- Two strings keep the old name. The key each organization's data is sealed with is
  derived with the info string `underthing organization <id>`
  (`src/organization/encryption.ts`): changing it would make every sealed value
  unreadable. And the local-storage key that tells other tabs of a sign-out stays
  `underthing-session-changed` (`src/lib/session-change.ts`), so a tab still running an
  earlier build hears it.

Governs: `package.json`, `src/organization/encryption.ts`, `src/lib/session-change.ts`
