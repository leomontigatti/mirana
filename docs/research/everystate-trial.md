# everystate trial: the outbox's send

A second trial of [everystate](https://github.com/mattzcarey/everystate), a TLA+ model checker, on
one promise in underthing. It was modelled at `f848ced`. The first trial, on 2026-11-18, is in
agent-workflow's `upstreams/decisions.md`. When a change needs a model, and how to write one:
[review.md](../agents/review.md#formal-verification). The spec and its configurations are in
[everystate/](everystate/).

## The promise

A queued outbox message reaches Meta at most once (`AtMostOnce`), and no call to Meta starts while
the number is held (`NoCallWhileHeld`). The model covers:

- the alarm's loop: `sendDueMessages` and `sendQueued` (`outbox.ts`);
- `send` (`sending.ts`);
- holds set by Meta's webhooks or by another sender's refusal;
- consent dropping a row between awaits;
- a fetch timeout, and eviction.

Two facts bound it:

- Alarms never overlap. workerd's `Worker::Actor::handleAlarm` awaits `runningAlarmTask` before
  the next alarm runs (`src/workerd/io/worker.c++`), and only `alarm()` runs the jobs
  (`organization-runtime.ts`). Cloudflare's alarm docs do not say so.
- There is no `await` between `reach` and the call to Meta in `send`, so the check and the call
  are one step.

## Run it

```sh
pnpm model-check docs/research/everystate/OutboxSend.tla                                                   # exit 0
pnpm model-check -config docs/research/everystate/OutboxSendTimeout.cfg docs/research/everystate/OutboxSend.tla  # exit 12
```

| Configuration            | Exit | What it shows                                              |
| ------------------------ | ---- | ---------------------------------------------------------- |
| `OutboxSend.cfg`         | 0    | both promises hold                                         |
| `OutboxSendEviction.cfg` | 12   | `AtMostOnce` broken by eviction, documented in `outbox.ts` |
| `OutboxSendTimeout.cfg`  | 12   | `AtMostOnce` broken by a timeout: LEO-58                   |
| `MutantNoReach.cfg`      | 12   | both `reach` checks removed: the loop's and `send`'s       |
| `MutantOverlap.cfg`      | 12   | overlapping alarms                                         |

Bounds: 2 rows, 2 alarm slots, 3 attempts, at most 1 eviction or timeout. A slot can start again once its alarm stops, so the number of invocations is not bounded, only how many run at once. `Big.cfg` (4 rows,
3 alarms) checks 21,912 distinct states in about half a second. Java TLC 2.19 gave the same verdicts
and the same state counts on every configuration.

## What it found

- **Eviction** between Meta accepting a row and the transaction that marks it sent sends it again.
  The comment at the top of `outbox.ts` documents and accepts this.
- **A timeout sends it again too, and that comment does not cover it: LEO-58.** Reading the code
  found this; the model's `TimedOut` step was written to include it, and the checker confirmed the
  order. A late reply gets the same throw and is marked not delivered (LEO-28, finding 6).
- `NoCallWhileHeld` holds, but by construction: `Pick` requires no hold. The evidence is that
  `send` has no `await` between `reach` and the call. The mutation removes both checks, the loop's and `send`'s, so it only
  shows that together they keep it, not what removing `send`'s alone would do.

## What the model leaves out

A second reviewer found these gaps; the first two are closed by `OutboxRequeue.tla` below:

- **No requeue.** `Drop` covers only `dropQueuedForPatient`. `requeueBefore` and
  `requeueOnStatus` (`template-messages.ts`) are missing, so the model passes while rubens#283
  (aftercare sent twice when attended is undone and re-marked mid-send) is open.
- **The wrong unit.** It counts accepted sends per row id. A patient sees them per appointment and
  template.
- **`SettleSent` cannot fail.** A throw in `send`'s store transaction would leave the row queued
  with no attempt spent. Whether that transaction can throw was not checked.
- **`TimedOut` stands for any throw after Meta accepted**, not only the 15 s abort.
- **Not modelled at all:** message content, template approval, and the assistant's turns. Holds end
  as a free `LiftHold` step, not in real time.

## The extended model: requeue and rebuild

[`OutboxRequeue.tla`](everystate/OutboxRequeue.tla) was written for LEO-58. It covers the timed
messages and adds every writer that drops, requeues or rebuilds them while a send is in flight: `dropQueuedForPatient`,
`requeueForPatient`, `requeueBefore` and `requeueOnStatus` (cancel and reinstate, undo and redo
attended), `rebuildTemplate` and `rebuildPicks`. It also adds `recordFailure` with its retry time.
Rows are inserted mid-send, and the promise counts what a patient gets per appointment and
template. LEO-58 accepted the duplicate a lost outcome causes, so the promise is
`DuplicateOnlyWhenLost`: a message goes twice only when Meta accepted a send whose outcome the
object never recorded.

| Configuration               | Exit | What it shows                                                        |
| --------------------------- | ---- | -------------------------------------------------------------------- |
| `OutboxRequeueMain.cfg`     | 12   | main as it is: rubens#283's trace, with no lost outcome              |
| `OutboxRequeue.cfg`         | 0    | with a stand-in for rubens#283's fix, only lost outcomes duplicate   |
| `OutboxRequeueTimeout.cfg`  | 12   | `AtMostOnce` broken by a throw after Meta accepted: LEO-58, accepted |
| `OutboxRequeueEviction.cfg` | 12   | `AtMostOnce` broken by eviction, accepted                            |
| `MutantNoReRead.cfg`        | 12   | `sendQueued` no longer re-reads the row before it sends              |

The stand-in (`Claim`) marks a row `sending` before the call and makes marking attended again
reuse a row claimed, queued or sent. The issue's wording, "reuses a claimed or sent message",
fails here: a row an eviction left `sending` is queued again after "attended" was undone, and
marking it again queues a second one. Bounds: 3 rows, 2 alarm slots, 3 attempts, at most one
eviction and one throw; `OutboxRequeue.cfg` checks 4,660,200 distinct states in 20 s with
`-workers auto`.

An alarm holds the object between its awaits, so no writer runs between reading the batch, or a
settle, and the next call. It still leaves out event notices (`change-messages.ts`), and changes
that make a new message by design: a move, and a retimed template that queues a reminder for its new
time (`rebuildTemplate`), whether the old one went or is still going. It also leaves out message content and liveness,
that is, whether a queued row eventually goes or drops.
