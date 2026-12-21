# ADR-0019: mirana and underthing talk over a service binding, in typed events delivered synchronously

**Status**: accepted; built: mirana takes the channel's events through the contract
(#571, contract 1.1 in #575), and its server reaches Meta only through the channel (#576);
the browser still opens Embedded Signup with Meta's SDK. The deploy order in
§ Consequences ran on 2026-12-11, so mirana no longer runs as `underthing` and Meta's
callback is the channel's. The contract of the split ADR-0018 decides.

Date: 2026-12-10. Decided with the business owner (#562).

underthing, the WhatsApp channel ([ADR-0018](./0018-product-named-mirana-underthing-the-channel.md)),
and each product that uses it are Workers on one Cloudflare account. They call each other
through **service bindings with RPC**: no public endpoint, no shared secret, and no
trip across the internet. underthing reads Meta's webhook into **typed
events** and hands them to the product **synchronously**: the product has stored them
when the call returns, and a failure becomes a 500 to Meta, which retries. underthing
passes patients' messages through and stores none of them.

## The two directions

- **The product calls underthing** for everything that touches Meta: finish an Embedded
  Signup (in either mode), read and leave a connection, send a template or a free text,
  show that a reply is being typed, open a message's media, and create, read and list
  templates. The product is named by the binding's `props`, never by an argument, so a
  product's code cannot name another's customers (the account's Worker configs are
  trusted: any of them could set any props); a customer is the product's own id (for
  mirana, the organization's). In mirana, `WhatsappCloud` and `MetaSignup` stay the
  seams, now over the binding, and a fake binding replaces the mocked Graph API in
  development and tests. `MetaSignup` changes shape: mirana's page still launches Meta's
  SDK with underthing's app and configuration ids, so mirana's address must be among the
  Meta app's allowed domains, and finishing the signup hands underthing the code and
  returns no token. A token never leaves underthing.
- **underthing calls the product** with each customer's events of one webhook call, on an
  entrypoint the product exports (`deliverWhatsappEvents(customerId, events)` in the
  proposal on #562). The events are those mirana's webhook reads today (`WhatsappEvents`):
  messages, delivery statuses, a template's status and category, the number's
  restrictions and limits. New with the split: the customer removing underthing from their
  account, and Meta refusing the connection's token on a call underthing made (mirana marks
  the connection failed on that today), delivered on the same entrypoint outside a webhook
  call. And coexistence's: a message the business sent from the WhatsApp Business app (an echo), the
  chat history in its batches or the customer's refusal to share it, and contacts added or
  removed in the app. Every product receives every kind and ignores what it has no use
  for.

## Typed events, versioned

underthing owns the reading of Meta's payload, so a change in Meta's format is fixed
once, there. The events are a versioned TypeScript contract: within a version a change
only adds, and a product ignores at run time a kind its types do not know yet; a removal
or a changed meaning is a new version, the version a product takes is in its binding's
`props`, and underthing serves both until every product moved.

An element of a routable change that underthing cannot read reaches the product as a
rejected element carrying Meta's JSON, which mirana keeps sealed for 30 days today. So
does an event of a field underthing does not read yet, which mirana drops unseen today.
What underthing cannot route to a connection is dropped with a 200 and a log line that
carries no content, as today.

## Synchronous delivery

The product only stores what it is handed; the work that follows (the assistant's turn,
the reply) runs later, from its own alarm, as ADR-0010 says. So the call is short, and
waiting for it is what makes Meta's own retries, for up to 7 days, the queue. Every event
must be safe to receive twice: when one customer of a call fails, Meta repeats the whole
call, and the others receive theirs again. Messages and statuses are already kept once by
their WhatsApp id; rejected elements are not (one row per element, no key), so the split
gives each a key, such as a hash of the element.

## Patients' data passes through

underthing stores ids, each connection's sealed token and PIN, its mode and the directory
that routes an id to its product and customer ([ADR-0012](./0012-whatsapp-directory-durable-object.md),
which moves with it). It stores no message, history, contact or media, and logs none of
their content; media is streamed through. Both Workers are run by the same person, so
this is no handing to a third party, but health data is sensitive under Ley 25.326:
underthing's privacy policy and #282 say that patients' messages pass through it.

## Where the code lives

The `underthing` repository becomes a pnpm workspace: `site/` (the Astro site that is the
whole repository today), `channel/` (the channel's Worker) and `contract/` (the methods'
and the events' types). mirana installs `contract/` from git at a tag, so taking a new
contract is a deliberate bump; the repository is private, so CI and Cloudflare's build
need a read token for it. (Amended 2026-12-10: the repository is public now, so they need
none.)

## Considered options

- **A queue between underthing and the product** (Cloudflare Queues): the usual advice for
  a webhook, but Meta already retries, a queue adds its own retries, a dead-letter path
  and a cost, and it does not keep order. To add if a product cannot store within a few
  seconds, or must outlast Meta's retry window, inside underthing and with no change to
  the product.
- **Forwarding Meta's payload raw**: no contract to keep, but every product would read
  Meta's format, and keep up with its changes, itself. underthing must read the payload
  anyway to route it.
- **HTTP with a shared secret**: works across accounts, which nothing needs; a secret to
  rotate and a public endpoint on each product.
- **The channel in a repository of its own**: one more repository for one Worker whose
  site, privacy policy and webhook address already live together on underthing.dev.

## Consequences

- The two Workers bind each other, so the first deploy of each needs the other one up,
  or a binding that is added in a second deploy. A new product also means a new binding
  in underthing and a redeploy of it.
- mirana is still deployed as the Worker `underthing` at app.underthing.dev, which is
  Meta's callback today (ADR-0018). The channel's Worker is named `underthing-channel`,
  beside the site's `underthing-site`, so no name is taken back. The order: mirana
  deploys under its own name at app.rubenssalud.com.ar, the channel's Worker is deployed,
  Meta's callback moves to it, and the old `underthing` Worker is deleted.
- Both mirana's webhook parsing (`src/server/whatsapp-webhook.ts`) and the WhatsApp
  directory leave mirana, with their tests; mirana's tests of what it does with an event
  stay and are fed by the fake.
- `WhatsappEvents` gives way to `contract/`'s events type once it exists, and this
  record's anchor moves with it.
- Meta's webhook, the app's secret and the system user's token move to underthing's
  Worker; mirana keeps none of Meta's secrets.

Governs: `WhatsappEvents`, `WhatsappCloud`, `MetaSignup`
