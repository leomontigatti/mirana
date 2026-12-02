# everystate trial: the outbox's send

A trial of [everystate](https://github.com/mattzcarey/everystate) 0.4.6 (a TLA+ model checker in
Rust, npm `everystate`) on one promise in underthing, modelled at `f848ced`. The spec and its
configurations are in [everystate/](everystate/).

## The promise

A queued outbox message reaches Meta at most once (`AtMostOnce`), and no call to Meta starts while
the number is held (`NoCallWhileHeld`). The model covers the alarm's loop
(`src/organization/outbox.ts` `sendDueMessages`, `sendQueued`), `send()` in
`src/organization/sending.ts`, holds set by Meta's webhooks or by another sender's refusal, consent
dropping a row between awaits, a fetch timeout and eviction. Each action cites the code it stands
for. Two facts bound the model:

- Alarms never overlap: workerd's `Worker::Actor::handleAlarm` awaits `runningAlarmTask` before
  the next alarm runs (`src/workerd/io/worker.c++`). Cloudflare's alarm docs do not say so.
- There is no `await` between the `reach()` read (`outbox.ts:381`, `sending.ts:143`) and the call to
  Meta (`sending.ts:147`), so the check and the call are one step.

## Run it

```sh
cd docs/research/everystate
npx everystate@0.4.6 OutboxSend.tla                                  # exit 0: both promises hold
npx everystate@0.4.6 -config OutboxSendEviction.cfg OutboxSend.tla   # exit 12: AtMostOnce (documented)
npx everystate@0.4.6 -config OutboxSendTimeout.cfg OutboxSend.tla    # exit 12: AtMostOnce (finding)
npx everystate@0.4.6 -config MutantNoReach.cfg OutboxSend.tla        # exit 12: reach() guard removed
npx everystate@0.4.6 -config MutantOverlap.cfg OutboxSend.tla        # exit 12: overlapping alarms
```

Bounds: 2 rows, 2 alarm invocations, 3 attempts, at most 1 eviction or timeout. `Big.cfg` (4 rows,
3 alarms) checks 21,912 distinct states in about half a second. Java TLC 2.19 gives the same
verdicts and the same state counts on every configuration.

## What it found

- **Eviction** between Meta accepting a row and the transaction that marks it sent sends it again.
  `outbox.ts:40-48` already documents and accepts this.
- **A timeout sends it again too, and the comment does not cover that.** `metaFetch` aborts after
  15 s (`graph-api.ts:160`). When Meta has accepted the template but the answer is late or lost,
  `send()` turns the throw into `notReached` (`sending.ts:147-158`), and `recordFailure`
  (`outbox.ts:350`, `234-246`) leaves the row queued with a later `dueAt`. The next alarm sends it
  again. Meta's send has no idempotency key (`graph-api.ts:282-295`). So the window that
  `outbox.ts:46` says is "open only when the object is evicted mid-send" also opens on any network
  failure after Meta took the request. For a late reply, the same throw marks a delivered reply
  `notDelivered` (`late-replies.ts:425`), so its writer may send it again by hand.
- `NoCallWhileHeld` holds. Removing the `reach()` guard breaks it in 4 steps.

## Not modelled

Message content and appointment moves. Template approval. The assistant's turns: their claims are
released before delivery, and alarms are serialized, so each reply is sent at most once by
construction. Real time: holds end as a free `LiftHold` step.
