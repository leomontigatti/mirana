---------------------------- MODULE OutboxSend ----------------------------
(* The outbox's send of a queued patient message (underthing @ f848ced).    *)
(* Promises: a queued message reaches Meta at most once; no call to Meta     *)
(* starts while the number is held.                                          *)
(* Each action names the code it stands for. One action = one stretch of     *)
(* code with no await in it (the object runs it without interleaving).       *)
EXTENDS Naturals, FiniteSets

CONSTANTS
  Msgs,          \* queued outbox rows
  Alarms,        \* alarm invocations the platform may start
  MaxAttempts,   \* retryDelaysMinutes length (src/lib/outbox.ts:62)
  MaxEvictions,  \* object evicted / deploy mid-alarm
  MaxTimeouts,   \* fetch aborted after 15s (graph-api.ts:160)
  Overlap,       \* may two alarm() run at once? FALSE: workerd worker.c++ handleAlarm awaits runningAlarmTask
  CheckReach     \* TRUE: reach() read before the call (outbox.ts:381, sending.ts:143)

VARIABLES
  state,      \* outboxMessage.state per row
  attempts,   \* outboxMessage.attempts
  accepted,   \* how many times Meta accepted each row (what the patient sees)
  held,       \* whatsappNumberHold active (whatsapp-limits.ts:23)
  pc,         \* per alarm: "idle" | "loop" | "await"
  batch,      \* per alarm: the due rows read at its start
  cur,        \* per alarm: the row being sent
  call,       \* per alarm: "none" | "pending" | "ok" | "limit"  (the request at Meta)
  calledWhileHeld,
  evictions, timeouts

vars == <<state, attempts, accepted, held, pc, batch, cur, call, calledWhileHeld, evictions, timeouts>>
NoMsg == "none"

TypeOK ==
  /\ state \in [Msgs -> {"queued", "sent", "failed", "dropped"}]
  /\ attempts \in [Msgs -> 0..MaxAttempts]
  /\ accepted \in [Msgs -> 0..3]
  /\ held \in BOOLEAN
  /\ pc \in [Alarms -> {"idle", "loop", "await"}]
  /\ batch \in [Alarms -> SUBSET Msgs]
  /\ cur \in [Alarms -> Msgs \cup {NoMsg}]
  /\ call \in [Alarms -> {"none", "pending", "ok", "limit"}]

Init ==
  /\ state = [m \in Msgs |-> "queued"]
  /\ attempts = [m \in Msgs |-> 0]
  /\ accepted = [m \in Msgs |-> 0]
  /\ held = FALSE
  /\ pc = [a \in Alarms |-> "idle"]
  /\ batch = [a \in Alarms |-> {}]
  /\ cur = [a \in Alarms |-> NoMsg]
  /\ call = [a \in Alarms |-> "none"]
  /\ calledWhileHeld = FALSE
  /\ evictions = 0 /\ timeouts = 0

\* organization-runtime.ts:146 alarm() -> outbox.ts:356-378 sendDueMessages reads every due queued row.
AlarmStart(a) ==
  /\ pc[a] = "idle"
  /\ Overlap \/ \A b \in Alarms : pc[b] = "idle"
  /\ \E m \in Msgs : state[m] = "queued"
  /\ pc' = [pc EXCEPT ![a] = "loop"]
  /\ batch' = [batch EXCEPT ![a] = {m \in Msgs : state[m] = "queued"}]
  /\ UNCHANGED <<state, attempts, accepted, held, cur, call, calledWhileHeld, evictions, timeouts>>

\* outbox.ts:381 reach() fails -> return: the rest stays queued.
StopOnHold(a) ==
  /\ pc[a] = "loop" /\ CheckReach /\ held
  /\ pc' = [pc EXCEPT ![a] = "idle"] /\ batch' = [batch EXCEPT ![a] = {}]
  /\ UNCHANGED <<state, attempts, accepted, held, cur, call, calledWhileHeld, evictions, timeouts>>

\* Batch done: alarm() returns.
AlarmEnd(a) ==
  /\ pc[a] = "loop" /\ batch[a] = {} /\ (~CheckReach \/ ~held)
  /\ pc' = [pc EXCEPT ![a] = "idle"]
  /\ UNCHANGED <<state, attempts, accepted, held, batch, cur, call, calledWhileHeld, evictions, timeouts>>

\* outbox.ts:381-384 -> sendQueued: toSend re-reads the row while queued (outbox.ts:178),
\* send() re-reads reach (sending.ts:143) and calls Meta (sending.ts:147). No await in between.
Pick(a, m) ==
  /\ pc[a] = "loop" /\ m \in batch[a] /\ (~CheckReach \/ ~held)
  /\ batch' = [batch EXCEPT ![a] = @ \ {m}]
  /\ IF state[m] = "queued"
       THEN /\ pc' = [pc EXCEPT ![a] = "await"]
            /\ cur' = [cur EXCEPT ![a] = m]
            /\ call' = [call EXCEPT ![a] = "pending"]
            /\ calledWhileHeld' = (calledWhileHeld \/ held)
       ELSE UNCHANGED <<pc, cur, call, calledWhileHeld>>
  /\ UNCHANGED <<state, attempts, accepted, held, evictions, timeouts>>

\* Meta takes the request: the patient gets the message.
MetaAccepts(a) ==
  /\ call[a] = "pending"
  /\ accepted' = [accepted EXCEPT ![cur[a]] = @ + 1]
  /\ call' = [call EXCEPT ![a] = "ok"]
  /\ UNCHANGED <<state, attempts, held, pc, batch, cur, calledWhileHeld, evictions, timeouts>>

\* Meta refuses for a limit on the number (holdingErrors, whatsapp-limits.ts:120).
MetaRefusesLimit(a) ==
  /\ call[a] = "pending"
  /\ call' = [call EXCEPT ![a] = "limit"]
  /\ UNCHANGED <<state, attempts, accepted, held, pc, batch, cur, calledWhileHeld, evictions, timeouts>>

\* sending.ts:164-171 + outbox.ts:337-341: one transaction stores it and marks the row sent.
SettleSent(a) ==
  /\ pc[a] = "await" /\ call[a] = "ok"
  /\ state' = [state EXCEPT ![cur[a]] = "sent"]
  /\ attempts' = [attempts EXCEPT ![cur[a]] = IF @ < MaxAttempts THEN @ + 1 ELSE @]
  /\ pc' = [pc EXCEPT ![a] = "loop"] /\ cur' = [cur EXCEPT ![a] = NoMsg] /\ call' = [call EXCEPT ![a] = "none"]
  /\ UNCHANGED <<accepted, held, batch, calledWhileHeld, evictions, timeouts>>

\* sending.ts:160 holdOnRefusal holds the number; outbox.ts:347 spends no attempt.
SettleLimited(a) ==
  /\ pc[a] = "await" /\ call[a] = "limit"
  /\ held' = TRUE
  /\ pc' = [pc EXCEPT ![a] = "loop"] /\ cur' = [cur EXCEPT ![a] = NoMsg] /\ call' = [call EXCEPT ![a] = "none"]
  /\ UNCHANGED <<state, attempts, accepted, batch, calledWhileHeld, evictions, timeouts>>

\* graph-api.ts:160 AbortSignal.timeout(15_000) rejects, whether or not Meta took it;
\* sending.ts:147-158 turns the throw into notReached; outbox.ts:350 recordFailure (outbox.ts:234-246)
\* keeps the row queued with a later dueAt, or fails it after the last attempt.
TimedOut(a) ==
  /\ pc[a] = "await" /\ call[a] \in {"pending", "ok"} /\ timeouts < MaxTimeouts
  /\ timeouts' = timeouts + 1
  /\ LET m == cur[a] IN
       /\ attempts' = [attempts EXCEPT ![m] = @ + 1]
       /\ state' = [state EXCEPT ![m] = IF attempts[m] + 1 >= MaxAttempts THEN "failed" ELSE @]
  /\ pc' = [pc EXCEPT ![a] = "loop"] /\ cur' = [cur EXCEPT ![a] = NoMsg] /\ call' = [call EXCEPT ![a] = "none"]
  /\ UNCHANGED <<accepted, held, batch, calledWhileHeld, evictions>>

\* The object is evicted mid-alarm (deploy, restart): the alarm is retried later (at-least-once alarms).
Evict(a) ==
  /\ pc[a] # "idle" /\ evictions < MaxEvictions
  /\ evictions' = evictions + 1
  /\ pc' = [pc EXCEPT ![a] = "idle"] /\ batch' = [batch EXCEPT ![a] = {}]
  /\ cur' = [cur EXCEPT ![a] = NoMsg] /\ call' = [call EXCEPT ![a] = "none"]
  /\ UNCHANGED <<state, attempts, accepted, held, calledWhileHeld, timeouts>>

\* Between awaits: Meta's webhook restricts the number, or another sender (inbox, late reply)
\* is refused for a limit (whatsapp-limits.ts:72-98 storeNumberEvent, sending.ts:160).
HoldNumber == /\ ~held /\ held' = TRUE
  /\ UNCHANGED <<state, attempts, accepted, pc, batch, cur, call, calledWhileHeld, evictions, timeouts>>
\* Meta's webhook lifts it, or the hold's time passes (whatsapp-limits.ts:25, 88-89).
LiftHold == /\ held /\ held' = FALSE
  /\ UNCHANGED <<state, attempts, accepted, pc, batch, cur, call, calledWhileHeld, evictions, timeouts>>

\* Consent turned off in an RPC between awaits (outbox.ts:54-63 dropQueuedForPatient).
Drop(m) == /\ state[m] = "queued" /\ state' = [state EXCEPT ![m] = "dropped"]
  /\ UNCHANGED <<attempts, accepted, held, pc, batch, cur, call, calledWhileHeld, evictions, timeouts>>

Next ==
  \/ \E a \in Alarms : AlarmStart(a) \/ StopOnHold(a) \/ AlarmEnd(a)
        \/ MetaAccepts(a) \/ MetaRefusesLimit(a) \/ SettleSent(a) \/ SettleLimited(a)
        \/ TimedOut(a) \/ Evict(a)
        \/ \E m \in Msgs : Pick(a, m)
  \/ HoldNumber \/ LiftHold
  \/ \E m \in Msgs : Drop(m)

Spec == Init /\ [][Next]_vars

\* The promises.
AtMostOnce == \A m \in Msgs : accepted[m] <= 1
NoCallWhileHeld == ~calledWhileHeld
=============================================================================
