---------------------------- MODULE OutboxAttendedAgain ----------------------------
(* The outbox's send against what drops and requeues its rows (rubens#283).  *)
(* One appointment, one template timed before it ("before") and one on or    *)
(* after its attendance ("after"). Promise: the patient gets each template's *)
(* message for the appointment at most once.                                 *)
(* One action = one stretch of code with no await in it, which the object    *)
(* runs without interleaving. Each action names the function it stands for. *)
EXTENDS Naturals, FiniteSets

CONSTANTS
  Rows,               \* outboxMessage rows the model may use
  MaxEvictions,       \* the object evicted mid-send (accepted in outbox.ts's header)
  MaxTimeouts,        \* a throw after Meta accepted (LEO-58)
  MaxUnknown,         \* the channel's outcomeUnknown: Meta's answer lost, whether or not it took the message
  Reuse,              \* TRUE: marking attended again reuses the template's earlier unsent row (the fix)
  SettleWhereQueued   \* TRUE: mutation, the send marks its row sent only while it is still queued

Templates == {"before", "after"}
NoRow == "none"

VARIABLES
  row,        \* [Rows -> [st, tpl]]: outboxMessage.state and the template it goes as
  accepted,   \* [Templates -> Nat]: the messages Meta accepted, what the patient sees
  status,     \* appointment.status: "booked" | "attended"
  consent,    \* patient.whatsappConsent
  picked,     \* [Templates -> BOOLEAN]: medicalServiceTemplate
  passed,     \* the before template's dueAt is past: it is due, and is no longer queued
  pc,         \* the alarm: "idle" | "loop" | "await" (alarms never overlap, OutboxSend.tla)
  batch,      \* the due rows sendDueMessages read at its start
  cur,        \* the row sendQueued is sending
  call,       \* the request at Meta: "none" | "pending" | "ok" | "refused"
  evictions, timeouts, unknown

vars == <<row, accepted, status, consent, picked, passed, pc, batch, cur, call, evictions, timeouts, unknown>>

States == {"free", "queued", "sent", "dropped", "failed"}

TypeOK ==
  /\ row \in [Rows -> [st : States, tpl : Templates \cup {NoRow}]]
  /\ accepted \in [Templates -> 0..3]
  /\ status \in {"booked", "attended"}
  /\ consent \in BOOLEAN
  /\ picked \in [Templates -> BOOLEAN]
  /\ passed \in BOOLEAN
  /\ pc \in {"idle", "loop", "await"}
  /\ batch \subseteq Rows
  /\ cur \in Rows \cup {NoRow}
  /\ call \in {"none", "pending", "ok", "refused"}

\* A slot an insert may take: never used, or a row nothing reads again. A dropped or failed row
\* timed before is read by nothing, nor is a failed one timed after; a dropped one timed after is
\* read when attended is marked again, under Reuse. The row in flight is never taken: its send
\* still writes it.
Free(rw) == {r \in Rows :
  \/ rw[r].st = "free"
  \/ /\ rw[r].st \in {"dropped", "failed"} /\ r # cur
     /\ (rw[r].tpl = "before" \/ rw[r].st = "failed" \/ ~Reuse)}

WithRow(rw, t) == LET r == CHOOSE r \in Free(rw) : TRUE
                  IN [rw EXCEPT ![r] = [st |-> "queued", tpl |-> t]]

DropQueued(rw, ts) ==
  [r \in Rows |-> IF rw[r].st = "queued" /\ rw[r].tpl \in ts
                    THEN [rw[r] EXCEPT !.st = "dropped"] ELSE rw[r]]

\* template-messages.ts requeueBefore, for an appointment booked or confirmed when upcoming:
\* drops its queued messages timed before it, then queueTimed(["before"]) skips one whose time passed.
RequeueBefore(rw, upcoming, withConsent, withPicks) ==
  LET dropped == DropQueued(rw, {"before"})
  IN IF upcoming /\ withConsent /\ withPicks["before"] /\ ~passed
       THEN WithRow(dropped, "before") ELSE dropped

\* template-messages.ts requeueOnStatus, on marking attended: queueTimed(attendedTimings) for the
\* templates with no sent row; under Reuse (queueAttended), an earlier row that did not fail is
\* queued again instead of a new one.
QueueAttended(rw) ==
  LET mine == {r \in Rows : rw[r].tpl = "after"}
      sent == \E r \in mine : rw[r].st = "sent"
      earlier == {r \in mine : rw[r].st \in {"queued", "dropped"}}
  IN IF ~consent \/ ~picked["after"] \/ sent THEN rw
     ELSE IF Reuse /\ earlier # {}
       THEN LET r == CHOOSE r \in earlier : TRUE IN [rw EXCEPT ![r].st = "queued"]
     ELSE WithRow(rw, "after")

Init ==
  /\ row = [r \in Rows |-> [st |-> "free", tpl |-> NoRow]]
  /\ accepted = [t \in Templates |-> 0]
  /\ status = "booked" /\ consent = TRUE /\ picked = [t \in Templates |-> TRUE] /\ passed = FALSE
  /\ pc = "idle" /\ batch = {} /\ cur = NoRow /\ call = "none"
  /\ evictions = 0 /\ timeouts = 0 /\ unknown = 0

Others == <<accepted, pc, batch, cur, call, evictions, timeouts, unknown>>

(* ---- What drops and requeues rows, each one RPC's transaction ---- *)

\* appointments.ts changeAppointmentStatus -> requeueOnStatus(booked -> attended):
\* requeueBefore (it leaves the upcoming statuses), then the attended branch.
MarkAttended ==
  /\ status = "booked" /\ Free(row) # {}
  /\ status' = "attended"
  /\ row' = QueueAttended(RequeueBefore(row, FALSE, consent, picked))
  /\ UNCHANGED <<consent, picked, passed>> /\ UNCHANGED Others

\* undoAppointmentStatus -> requeueOnStatus(attended -> booked): requeueBefore, then
\* dropQueued(attendedTimings).
UndoAttended ==
  /\ status = "attended" /\ Free(row) # {}
  /\ status' = "booked"
  /\ row' = DropQueued(RequeueBefore(row, TRUE, consent, picked), {"after"})
  /\ UNCHANGED <<consent, picked, passed>> /\ UNCHANGED Others

\* patients.ts, consent off -> outbox.ts dropQueuedForPatient.
ConsentOff ==
  /\ consent /\ consent' = FALSE
  /\ row' = DropQueued(row, Templates)
  /\ UNCHANGED <<status, picked, passed>> /\ UNCHANGED Others

\* Consent on -> outbox.ts requeueForPatient -> requeueBefore for an upcoming appointment.
ConsentOn ==
  /\ ~consent /\ Free(row) # {} /\ consent' = TRUE
  /\ row' = IF status = "booked" THEN RequeueBefore(row, TRUE, TRUE, picked) ELSE row
  /\ UNCHANGED <<status, picked, passed>> /\ UNCHANGED Others

\* template-messages.ts rebuildTemplate(t), on a retime or Meta's approval, for an upcoming
\* appointment: drops its queued rows of t not yet due, then queues one timed before if none waits.
\* A row timed after is dropped whether or not it is due: a superset of what the code drops.
RebuildTemplate(t) ==
  /\ status = "booked" /\ Free(row) # {}
  /\ LET notDue == IF t = "before" THEN ~passed ELSE TRUE
         dropped == IF notDue THEN DropQueued(row, {t}) ELSE row
         waiting == \E r \in Rows : dropped[r].st = "queued" /\ dropped[r].tpl = t
     IN row' = IF t = "before" /\ ~waiting /\ consent /\ picked[t] /\ ~passed
                 THEN WithRow(dropped, t) ELSE dropped
  /\ UNCHANGED <<status, consent, picked, passed>> /\ UNCHANGED Others

\* template-messages.ts rebuildPicks: the medical service stops picking t, due rows included.
Unpick(t) ==
  /\ picked[t] /\ picked' = [picked EXCEPT ![t] = FALSE]
  /\ row' = DropQueued(row, {t})
  /\ UNCHANGED <<status, consent, passed>> /\ UNCHANGED Others

\* rebuildPicks: it picks t again; queueTimed(["before"]) for its upcoming appointments.
Repick(t) ==
  /\ ~picked[t] /\ Free(row) # {}
  /\ picked' = [picked EXCEPT ![t] = TRUE]
  /\ row' = IF t = "before" /\ status = "booked" /\ consent /\ ~passed
              THEN WithRow(row, t) ELSE row
  /\ UNCHANGED <<status, consent, passed>> /\ UNCHANGED Others

\* The before template's time comes.
Tick == ~passed /\ passed' = TRUE
  /\ UNCHANGED <<row, status, consent, picked>> /\ UNCHANGED Others

(* ---- The alarm: outbox.ts sendDueMessages -> sendQueued -> sending.ts send ---- *)

Due(r) == row[r].tpl = "after" \/ passed
StillAbout(r) == IF row[r].tpl = "after" THEN status = "attended" ELSE status = "booked"
Env == <<status, consent, picked, passed>>
Ends == <<evictions, timeouts, unknown>>

\* sendDueMessages reads every due queued row.
AlarmStart ==
  /\ pc = "idle"
  /\ batch' = {r \in Rows : row[r].st = "queued" /\ Due(r)}
  /\ batch' # {} /\ pc' = "loop"
  /\ UNCHANGED <<row, accepted, cur, call>> /\ UNCHANGED Env /\ UNCHANGED Ends

AlarmEnd == pc = "loop" /\ batch = {} /\ pc' = "idle"
  /\ UNCHANGED <<row, accepted, batch, cur, call>> /\ UNCHANGED Env /\ UNCHANGED Ends

\* sendQueued: toSend reads the row while queued (readQueued), drops it when stillAbout or consent
\* fails (dropReason), else send() calls Meta with no await in between.
Pick(r) ==
  /\ pc = "loop" /\ r \in batch
  /\ batch' = batch \ {r}
  /\ IF row[r].st # "queued" THEN UNCHANGED <<row, pc, cur, call>>
     ELSE IF ~StillAbout(r) \/ ~consent
       THEN /\ row' = [row EXCEPT ![r].st = "dropped"] /\ UNCHANGED <<pc, cur, call>>
     ELSE /\ pc' = "await" /\ cur' = r /\ call' = "pending" /\ UNCHANGED row
  /\ UNCHANGED accepted /\ UNCHANGED Env /\ UNCHANGED Ends

MetaAccepts ==
  /\ call = "pending" /\ call' = "ok"
  /\ accepted' = [accepted EXCEPT ![row[cur].tpl] = @ + 1]
  /\ UNCHANGED <<row, pc, batch, cur>> /\ UNCHANGED Env /\ UNCHANGED Ends

MetaRefuses ==
  /\ call = "pending" /\ call' = "refused"
  /\ UNCHANGED <<row, accepted, pc, batch, cur>> /\ UNCHANGED Env /\ UNCHANGED Ends

Done == pc' = "loop" /\ cur' = NoRow /\ call' = "none"

\* send's transaction stores the message; sendQueued's settle marks the row sent, by id alone.
SettleSent ==
  /\ pc = "await" /\ call = "ok"
  /\ row' = IF SettleWhereQueued /\ row[cur].st # "queued" THEN row
            ELSE [row EXCEPT ![cur].st = "sent"]
  /\ Done /\ UNCHANGED <<accepted, batch>> /\ UNCHANGED Env /\ UNCHANGED Ends

\* recordFailure: a refusal, or a limit holding the number, leaves the row as it is with a later
\* dueAt; the last attempt marks it failed, by id alone.
Failed(r) == \E s \in {row[r].st, "failed"} : row' = [row EXCEPT ![r].st = s]

SettleRefused ==
  /\ pc = "await" /\ call = "refused" /\ Failed(cur)
  /\ Done /\ UNCHANGED <<accepted, batch>> /\ UNCHANGED Env /\ UNCHANGED Ends

\* A throw after Meta accepted takes recordFailure's path too (LEO-58).
TimedOut ==
  /\ pc = "await" /\ call = "ok" /\ timeouts < MaxTimeouts /\ timeouts' = timeouts + 1
  /\ Failed(cur)
  /\ Done /\ UNCHANGED <<accepted, batch, evictions, unknown>> /\ UNCHANGED Env

\* The channel answers outcomeUnknown, whether Meta took the message (call "ok") or not: sendQueued
\* marks the row sent, by id alone, with no message stored, and never sends it again.
OutcomeUnknown ==
  /\ pc = "await" /\ call \in {"ok", "refused"} /\ unknown < MaxUnknown /\ unknown' = unknown + 1
  /\ row' = [row EXCEPT ![cur].st = "sent"]
  /\ Done /\ UNCHANGED <<accepted, batch, evictions, timeouts>> /\ UNCHANGED Env

\* The object evicted mid-alarm: the alarm runs again later.
Evict ==
  /\ pc # "idle" /\ evictions < MaxEvictions /\ evictions' = evictions + 1
  /\ pc' = "idle" /\ batch' = {} /\ cur' = NoRow /\ call' = "none"
  /\ UNCHANGED <<row, accepted, timeouts, unknown>> /\ UNCHANGED Env

Next ==
  \/ MarkAttended \/ UndoAttended \/ ConsentOff \/ ConsentOn \/ Tick
  \/ \E t \in Templates : RebuildTemplate(t) \/ Unpick(t) \/ Repick(t)
  \/ AlarmStart \/ AlarmEnd \/ \E r \in Rows : Pick(r)
  \/ MetaAccepts \/ MetaRefuses \/ SettleSent \/ SettleRefused \/ TimedOut \/ OutcomeUnknown \/ Evict

Spec == Init /\ [][Next]_vars

AtMostOncePerTemplate == \A t \in Templates : accepted[t] <= 1
=============================================================================
