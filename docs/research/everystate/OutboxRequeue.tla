---------------------------- MODULE OutboxRequeue ----------------------------
(* The outbox's send with everything that drops, requeues or rebuilds rows    *)
(* around it (LEO-58). Extends OutboxSend.tla: rows are inserted while a send *)
(* is in flight, and the promise counts what a patient gets per appointment   *)
(* and template, not per row.                                                 *)
(* Scope: the timed messages (template-messages.ts). Event notices            *)
(* (change-messages.ts) are left out, and so is a change that makes a new     *)
(* message by design: a move, or a retimed template queueing one for its new  *)
(* time (rebuildTemplate), whether the old one went or is still going.        *)
(* Promise: a patient gets a message twice only when the outcome of a send    *)
(* Meta accepted was lost (the object was evicted, or the call threw after    *)
(* Meta took it): the window outbox.ts accepts.                               *)
(* One action = one stretch of code with no await in it.                      *)
EXTENDS Naturals, FiniteSets

CONSTANTS
  Alarms,        \* alarm invocations the platform may start
  MaxAttempts,   \* maxOutboxAttempts (src/lib/outbox.ts)
  MaxEvictions,  \* object evicted mid-alarm
  MaxThrows,     \* metaFetch aborted after 15 s, or any other throw out of the call (graph-api.ts)
  Claim,         \* TRUE: a stand-in for rubens#283's fix: the send marks the row `sending`
                 \* before the call, and marking attended again reuses a row claimed,
                 \* queued or sent instead of queueing a new one
  ReRead         \* TRUE: sendQueued re-reads the row while queued (toSend, readQueued)

\* outboxMessage rows: r1 and r2 queued at the start, r3 not inserted yet.
Rows == {"r1", "r2", "r3"}
\* The two messages that interleave with a send: one timed before appointment B
\* (requeueBefore, rebuildTemplate) and the aftercare of appointment A
\* (requeueOnStatus, rubens#283). One patient, one medical service.
Keys == {"before", "after"}
NoRow == "none"

VARIABLES
  rstate,     \* outboxMessage.state per row; "unused" = not inserted yet
  rkey,       \* which message a row is
  due,        \* dueAt <= now
  attempts,   \* outboxMessage.attempts
  accepted,   \* per message: how many times Meta accepted it (what the patient sees)
  lost,       \* per message: accepted sends whose outcome the object never recorded
  held,       \* whatsappNumberHold active
  upcoming,   \* appointment B is booked or confirmed
  attended,   \* appointment A is attended
  consent,    \* patient.whatsappConsent
  picked,     \* the medical service picks the templates
  pc, batch, cur, call,
  calledWhileHeld, evictions, throws

vars == <<rstate, rkey, due, attempts, accepted, lost, held, upcoming, attended, consent,
          picked, pc, batch, cur, call, calledWhileHeld, evictions, throws>>
apps == <<held, upcoming, attended, consent, picked>>
alarm == <<pc, batch, cur, call, calledWhileHeld, evictions, throws>>

TypeOK ==
  /\ rstate \in [Rows -> {"unused", "queued", "sending", "sent", "failed", "dropped"}]
  /\ rkey \in [Rows -> Keys \cup {NoRow}]
  /\ due \in [Rows -> BOOLEAN]
  /\ attempts \in [Rows -> 0..MaxAttempts]
  /\ accepted \in [Keys -> Nat] /\ lost \in [Keys -> Nat]
  /\ pc \in [Alarms -> {"idle", "loop", "await"}]
  /\ batch \in [Alarms -> SUBSET Rows]
  /\ cur \in [Alarms -> Rows \cup {NoRow}]
  /\ call \in [Alarms -> {"none", "pending", "ok", "limit", "refused"}]

\* r1: the reminder before B, due. r2: A's aftercare, due.
Init ==
  /\ rstate = [r \in Rows |-> IF r = "r3" THEN "unused" ELSE "queued"]
  /\ rkey = [r \in Rows |-> CASE r = "r1" -> "before" [] r = "r2" -> "after" [] OTHER -> NoRow]
  /\ due = [r \in Rows |-> r # "r3"]
  /\ attempts = [r \in Rows |-> 0]
  /\ accepted = [k \in Keys |-> 0] /\ lost = [k \in Keys |-> 0]
  /\ held = FALSE /\ upcoming = TRUE /\ attended = TRUE /\ consent = TRUE /\ picked = TRUE
  /\ pc = [a \in Alarms |-> "idle"] /\ batch = [a \in Alarms |-> {}]
  /\ cur = [a \in Alarms |-> NoRow] /\ call = [a \in Alarms |-> "none"]
  /\ calledWhileHeld = FALSE /\ evictions = 0 /\ throws = 0

Queued(r) == rstate[r] = "queued"
\* What dropQueued and its kin match: `state = 'queued'`, so never a row mid-send under Claim.
DropWhere(P(_)) == [r \in Rows |-> IF Queued(r) /\ P(r) THEN "dropped" ELSE rstate[r]]
\* notSentFor (template-messages.ts): a template that went to the appointment is not queued again.
\* Under Claim, nor one claimed, or queued again after an eviction left it claimed (Recover).
GoneOrGoing(k) == \E r \in Rows : rkey[r] = k /\ (rstate[r] = "sent" \/ (Claim /\ rstate[r] \in {"sending", "queued"}))
\* toSend -> dropReason -> stillAbout (outbox.ts).
StillAbout(r) == consent /\ (rkey[r] = "before" => upcoming) /\ (rkey[r] = "after" => attended)

\* An alarm between its awaits holds the object: from reading the batch, or from
\* a settle, to the next call to Meta, the loop runs with no await that lets an
\* RPC, a webhook or a later time in (sendDueMessages, sendQueued).
InLoop == \E a \in Alarms : pc[a] = "loop"

Untouched == UNCHANGED <<attempts, accepted, lost>> /\ UNCHANGED alarm

------------------------------------------------------------------------------
\* The alarm: sendDueMessages, sendQueued, send.

\* sendDueMessages reads every due queued row.
AlarmStart(a) ==
  /\ \A b \in Alarms : pc[b] = "idle"
  /\ \E r \in Rows : Queued(r) /\ due[r]
  /\ pc' = [pc EXCEPT ![a] = "loop"]
  /\ batch' = [batch EXCEPT ![a] = {r \in Rows : Queued(r) /\ due[r]}]
  /\ UNCHANGED <<rstate, rkey, due, attempts, accepted, lost, cur, call, calledWhileHeld, evictions, throws>>
  /\ UNCHANGED apps

\* The loop's reach() fails: return, the rest stays queued.
StopOnHold(a) ==
  /\ pc[a] = "loop" /\ held
  /\ pc' = [pc EXCEPT ![a] = "idle"] /\ batch' = [batch EXCEPT ![a] = {}]
  /\ UNCHANGED <<rstate, rkey, due, attempts, accepted, lost, cur, call, calledWhileHeld, evictions, throws>>
  /\ UNCHANGED apps

AlarmEnd(a) ==
  /\ pc[a] = "loop" /\ batch[a] = {} /\ ~held
  /\ pc' = [pc EXCEPT ![a] = "idle"]
  /\ UNCHANGED <<rstate, rkey, due, attempts, accepted, lost, batch, cur, call, calledWhileHeld, evictions, throws>>
  /\ UNCHANGED apps

\* sendQueued: toSend re-reads the row while queued and drops it when no longer
\* about its appointment; send() reads reach and calls Meta, no await in between.
Pick(a, r) ==
  /\ pc[a] = "loop" /\ r \in batch[a] /\ ~held
  /\ batch' = [batch EXCEPT ![a] = @ \ {r}]
  /\ IF ReRead /\ ~Queued(r)
       THEN UNCHANGED <<rstate, pc, cur, call, calledWhileHeld>>
     ELSE IF ~StillAbout(r)
       THEN /\ rstate' = [rstate EXCEPT ![r] = "dropped"]
            /\ UNCHANGED <<pc, cur, call, calledWhileHeld>>
     ELSE /\ pc' = [pc EXCEPT ![a] = "await"]
          /\ cur' = [cur EXCEPT ![a] = r]
          /\ call' = [call EXCEPT ![a] = "pending"]
          /\ rstate' = IF Claim THEN [rstate EXCEPT ![r] = "sending"] ELSE rstate
          /\ calledWhileHeld' = (calledWhileHeld \/ held)
  /\ UNCHANGED <<rkey, due, attempts, accepted, lost, evictions, throws>> /\ UNCHANGED apps

\* Meta takes the request: the patient gets the message.
MetaAccepts(a) ==
  /\ call[a] = "pending"
  /\ accepted' = [accepted EXCEPT ![rkey[cur[a]]] = @ + 1]
  /\ call' = [call EXCEPT ![a] = "ok"]
  /\ UNCHANGED <<rstate, rkey, due, attempts, lost, pc, batch, cur, calledWhileHeld, evictions, throws>>
  /\ UNCHANGED apps

\* Meta refuses: for a limit on the number (holdingErrors), or for anything else.
MetaRefuses(a) ==
  /\ call[a] = "pending"
  /\ \E answer \in {"limit", "refused"} : call' = [call EXCEPT ![a] = answer]
  /\ UNCHANGED <<rstate, rkey, due, attempts, accepted, lost, pc, batch, cur, calledWhileHeld, evictions, throws>>
  /\ UNCHANGED apps

Done(a) == pc' = [pc EXCEPT ![a] = "loop"] /\ cur' = [cur EXCEPT ![a] = NoRow] /\ call' = [call EXCEPT ![a] = "none"]

\* recordFailure (outbox.ts): `where id` only, so a row dropped mid-send keeps its
\* state and gets a later dueAt; any row turns failed after its last attempt.
RecordFailure(r) ==
  /\ attempts' = [attempts EXCEPT ![r] = @ + 1]
  /\ rstate' = [rstate EXCEPT ![r] =
       IF attempts[r] + 1 >= MaxAttempts THEN "failed"
       ELSE IF @ = "sending" THEN "queued" ELSE @]
  /\ due' = [due EXCEPT ![r] = FALSE]

\* send's transaction: storeOutgoing, then sendQueued's settle marks the row sent (`where id` only).
SettleSent(a) ==
  /\ pc[a] = "await" /\ call[a] = "ok"
  /\ rstate' = [rstate EXCEPT ![cur[a]] = "sent"]
  /\ attempts' = [attempts EXCEPT ![cur[a]] = IF @ < MaxAttempts THEN @ + 1 ELSE @]
  /\ Done(a)
  /\ UNCHANGED <<rkey, due, accepted, lost, batch, calledWhileHeld, evictions, throws>> /\ UNCHANGED apps

\* holdOnRefusal holds the number; sendQueued spends no attempt.
SettleLimited(a) ==
  /\ pc[a] = "await" /\ call[a] = "limit"
  /\ held' = TRUE
  /\ rstate' = [rstate EXCEPT ![cur[a]] = IF @ = "sending" THEN "queued" ELSE @]
  /\ Done(a)
  /\ UNCHANGED <<rkey, due, attempts, accepted, lost, batch, calledWhileHeld, evictions, throws>>
  /\ UNCHANGED <<upcoming, attended, consent, picked>>

SettleRefused(a) ==
  /\ pc[a] = "await" /\ call[a] = "refused"
  /\ RecordFailure(cur[a]) /\ Done(a)
  /\ UNCHANGED <<rkey, accepted, lost, batch, calledWhileHeld, evictions, throws>> /\ UNCHANGED apps

\* LEO-58: metaFetch throws, whether or not Meta took the request; send() returns
\* notReached and sendQueued records a failure, so the row goes again later.
Throw(a) ==
  /\ pc[a] = "await" /\ call[a] \in {"pending", "ok"} /\ throws < MaxThrows
  /\ throws' = throws + 1
  /\ lost' = IF call[a] = "ok" THEN [lost EXCEPT ![rkey[cur[a]]] = @ + 1] ELSE lost
  /\ RecordFailure(cur[a]) /\ Done(a)
  /\ UNCHANGED <<rkey, accepted, batch, calledWhileHeld, evictions>> /\ UNCHANGED apps

\* The object is evicted mid-alarm; the alarm runs again later.
Evict(a) ==
  /\ pc[a] # "idle" /\ evictions < MaxEvictions
  /\ evictions' = evictions + 1
  /\ lost' = IF pc[a] = "await" /\ call[a] = "ok" THEN [lost EXCEPT ![rkey[cur[a]]] = @ + 1] ELSE lost
  /\ pc' = [pc EXCEPT ![a] = "idle"] /\ batch' = [batch EXCEPT ![a] = {}]
  /\ cur' = [cur EXCEPT ![a] = NoRow] /\ call' = [call EXCEPT ![a] = "none"]
  /\ UNCHANGED <<rstate, rkey, due, attempts, accepted, calledWhileHeld, throws>> /\ UNCHANGED apps

\* Under Claim, a row left `sending` by an eviction is sent again, as outbox.ts
\* says it must be (dropping it would lose a reminder silently).
Recover(r) ==
  /\ ~InLoop
  /\ Claim /\ rstate[r] = "sending" /\ \A a \in Alarms : cur[a] # r
  /\ rstate' = [rstate EXCEPT ![r] = "queued"]
  /\ UNCHANGED <<rkey, due, apps>> /\ Untouched

\* A failed attempt's retry time comes (retryAt).
RetryDue(r) ==
  /\ ~InLoop
  /\ Queued(r) /\ ~due[r]
  /\ due' = [due EXCEPT ![r] = TRUE]
  /\ UNCHANGED <<rstate, rkey, apps>> /\ Untouched

------------------------------------------------------------------------------
\* Writers between the alarm's awaits: each one transaction of an RPC or a webhook.

\* Meta's webhook restricts or lifts the number, or another sender is refused for a limit.
HoldNumber == ~InLoop /\ ~held /\ held' = TRUE /\ UNCHANGED <<rstate, rkey, due, upcoming, attended, consent, picked>> /\ Untouched
LiftHold == ~InLoop /\ held /\ held' = FALSE /\ UNCHANGED <<rstate, rkey, due, upcoming, attended, consent, picked>> /\ Untouched

\* dropQueuedForPatient, in the transaction that turns consent off.
ConsentOff ==
  /\ ~InLoop
  /\ consent /\ consent' = FALSE
  /\ rstate' = DropWhere(LAMBDA r : TRUE)
  /\ UNCHANGED <<rkey, due, held, upcoming, attended, picked>> /\ Untouched

\* requeueForPatient -> requeueBefore: drops B's queued reminder and queues it
\* for its time, which has passed, so queueTimed skips it.
ConsentOn ==
  /\ ~InLoop
  /\ ~consent /\ consent' = TRUE
  /\ rstate' = IF upcoming THEN DropWhere(LAMBDA r : rkey[r] = "before") ELSE rstate
  /\ UNCHANGED <<rkey, due, held, upcoming, attended, picked>> /\ Untouched

\* requeueOnStatus for B leaving or re-entering booked/confirmed (cancelled,
\* reinstated): requeueBefore, whose new reminder's time has passed.
ToggleB ==
  /\ ~InLoop
  /\ upcoming' = ~upcoming
  /\ rstate' = DropWhere(LAMBDA r : rkey[r] = "before")
  /\ UNCHANGED <<rkey, due, held, attended, consent, picked>> /\ Untouched

\* requeueOnStatus: undoing attended drops A's queued aftercare (dropQueued).
UndoAttended ==
  /\ ~InLoop
  /\ attended /\ attended' = FALSE
  /\ rstate' = DropWhere(LAMBDA r : rkey[r] = "after")
  /\ UNCHANGED <<rkey, due, held, upcoming, consent, picked>> /\ Untouched

\* requeueOnStatus: marking attended queues the aftercare (queueTimed) unless
\* notSentFor finds it gone; queueTimed queues nothing without consent or a pick.
MarkAttended ==
  /\ ~InLoop
  /\ ~attended /\ attended' = TRUE
  /\ IF consent /\ picked /\ ~GoneOrGoing("after") /\ rstate["r3"] = "unused"
       THEN /\ rstate' = [rstate EXCEPT !["r3"] = "queued"]
            /\ rkey' = [rkey EXCEPT !["r3"] = "after"]
            /\ due' = [due EXCEPT !["r3"] = TRUE]
       ELSE UNCHANGED <<rstate, rkey, due>>
  /\ UNCHANGED <<held, upcoming, consent, picked>> /\ Untouched

\* rebuildTemplate (a timing change, or Meta approving a version): drops B's
\* queued reminder still ahead (dueAt > now: one waiting for a retry), and queues
\* one for its time only when none is left queued: passed, so skipped.
Rebuild ==
  /\ ~InLoop
  /\ upcoming
  /\ rstate' = DropWhere(LAMBDA r : rkey[r] = "before" /\ ~due[r])
  /\ UNCHANGED <<rkey, due, held, upcoming, attended, consent, picked>> /\ Untouched

\* rebuildPicks: the medical service stops picking the templates (drops every
\* queued one, due ones too), or picks them again (queues only what is before: passed).
Unpick ==
  /\ ~InLoop
  /\ picked /\ picked' = FALSE
  /\ rstate' = DropWhere(LAMBDA r : TRUE)
  /\ UNCHANGED <<rkey, due, held, upcoming, attended, consent>> /\ Untouched
Repick ==
  /\ ~InLoop
  /\ ~picked /\ picked' = TRUE
  /\ UNCHANGED <<rstate, rkey, due, held, upcoming, attended, consent>> /\ Untouched

Next ==
  \/ \E a \in Alarms :
        \/ AlarmStart(a) \/ StopOnHold(a) \/ AlarmEnd(a) \/ MetaAccepts(a) \/ MetaRefuses(a)
        \/ SettleSent(a) \/ SettleLimited(a) \/ SettleRefused(a) \/ Throw(a) \/ Evict(a)
        \/ \E r \in Rows : Pick(a, r)
  \/ \E r \in Rows : Recover(r) \/ RetryDue(r)
  \/ HoldNumber \/ LiftHold \/ ConsentOff \/ ConsentOn \/ ToggleB
  \/ UndoAttended \/ MarkAttended \/ Rebuild \/ Unpick \/ Repick

Spec == Init /\ [][Next]_vars

\* A message goes twice only when a send's outcome was lost: the window outbox.ts documents.
DuplicateOnlyWhenLost == \A k \in Keys : accepted[k] <= 1 + lost[k]
\* The stronger promise, which LEO-58 breaks.
AtMostOnce == \A k \in Keys : accepted[k] <= 1
NoCallWhileHeld == ~calledWhileHeld
=============================================================================
