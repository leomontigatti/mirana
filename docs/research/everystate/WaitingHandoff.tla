---------------------------- MODULE WaitingHandoff ----------------------------
(* A handoff to reception the patient's messages call for while a person      *)
(* holds the conversation (mirana #597, docs/domain/assistant.md § Inbox).    *)
(* Promises: while a person holds it, no handoff to reception opens for the  *)
(* first time (NoOpenWhileHeld); once quiet and nobody holds it, the patient's latest    *)
(* request has one open unless a person's reply answered it (NoLostRequest);  *)
(* and no handoff #597 decides, at the hold's end or answered when its turn   *)
(* settled, is open while a reply since the request, that did not fail nor    *)
(* was deleted, answered it (NoNeedlessHandoff).                               *)
(* One action = one stretch of code with no await (the object runs it         *)
(* without interleaving).                                                    *)
(* Run: pnpm model-check -config docs/research/everystate/WaitingHandoff.cfg  *)
(*      docs/research/everystate/WaitingHandoff.tla  (passes: 9,151,280      *)
(* distinct states, Late = 0). Mutants: WaitingHandoffNoWait.cfg,            *)
(* NoWaitAgain and NoHoldFirst fail NoOpenWhileHeld (exit 13), NoCheckAnswer  *)
(* fails NoNeedlessHandoff and NoNewest fails NoLostRequest (exit 12).        *)
(* WaitingHandoffLateEcho.cfg (Late = 1) fails NoLostRequest on behaviour      *)
(* main had before #597: a phone reply echoed late, answering an older         *)
(* request, closes the open handoff that also covered a newer one. A handoff  *)
(* a turn opened unheld dates from its settling, so a phone echo typed after  *)
(* the request but before it opened does not close it; such rows ("opened")  *)
(* are left out of NoNeedlessHandoff.                                         *)
(* A reply answers a request by its time alone here, and a reopen by the      *)
(* row's time: the code judges both by the patient's message                  *)
(* (person-answers.ts: an inbox reply from the request's arrival, a phone     *)
(* reply from Meta's time, both stored after it; handoff.requestMessageId),   *)
(* which, with Meta delivering an older message late, the Workers tests       *)
(* cover.                                                                     *)
(* Leaves out: handoffs to the practitioner (they open at once), late inbox   *)
(* replies (late-replies.ts), a phone reply's "superseded" rule in            *)
(* reopenClosedBy, recipients and notifications beyond "told", a waiting      *)
(* request's reason and media, and turns that want no handoff.               *)
(* Last confirmed against the code on fix/held-conversation-handoffs, based   *)
(* on a6f2813.                                                                *)
EXTENDS Integers, Sequences, FiniteSets

CONSTANTS
  Replies,      \* person replies that may be written (inbox or phone)
  MaxAsks,      \* the patient's messages
  MaxTime,      \* the clock's bound
  ReturnTime,   \* the admin's return time (returnAfterHours), in ticks
  Late,         \* how late Meta may echo a phone reply
  Wait,         \* TRUE: a reception handoff waits on a hold (openOrWait); FALSE: opens at once, as before #597
  CheckAnswer,  \* TRUE: openWaiting records one a reply answered closed (personReplySince)
  Newest,       \* TRUE: a reply must come after the newest waiting request; FALSE: after the first
  WaitAgain,    \* TRUE: a record never told whose reply fails during a new hold waits on it (openRecorded)
  HoldFirst     \* TRUE: a reply deleted on the phone starts the phone's hold before its handoffs reopen (message-changes.ts)

None == -1

VARIABLES
  now,        \* Date.now()
  holder,     \* conversation.heldBy / heldByPhone: "none" | "member" | "phone"
  heldUntil,  \* conversation.heldUntil
  asked,      \* patient messages received
  lastAsk,    \* sentAt of the newest patient message
  judged,     \* patient messages a settled turn judged
  turn,       \* the turn in flight: [pc |-> "idle" | "read", since |-> sentAt of its newest message, upTo |-> messages it read]
  request,    \* since of the newest turn that wanted a handoff to reception (None: none yet)
  waiting,    \* conversation.waitingHandoff.since (None: nothing waits)
  hs,         \* handoffs to reception, oldest first: [state, openedAt, by]
  replies     \* r |-> [st: "unused" | "sending" | "live" | "failed" | "deleted" | "rejected", at, storedAt, phone]

vars == <<now, holder, heldUntil, asked, lastAsk, judged, turn, request, waiting, hs, replies>>

Times == 0..MaxTime
States == {"unused", "sending", "live", "failed", "deleted", "rejected"}

TypeOK ==
  /\ now \in Times
  /\ holder \in {"none", "member", "phone"}
  /\ heldUntil \in 0..(MaxTime + ReturnTime)
  /\ asked \in 0..MaxAsks /\ judged \in 0..MaxAsks /\ judged <= asked
  /\ lastAsk \in Times
  /\ turn.pc \in {"idle", "read"} /\ turn.since \in Times /\ turn.upTo \in 0..MaxAsks
  /\ request \in Times \cup {None}
  /\ waiting \in Times \cup {None}
  /\ \A i \in 1..Len(hs) : hs[i].state \in {"open", "closed", "dropped"} /\ hs[i].told \in BOOLEAN /\ hs[i].openedAt \in Times
                           /\ hs[i].by \in Replies \cup {"none"}
                           /\ hs[i].via \in {"opened", "waited", "answered"}
  /\ \A r \in Replies : replies[r].st \in States /\ replies[r].at \in Times
                        /\ replies[r].storedAt \in Times /\ replies[r].phone \in BOOLEAN

Init ==
  /\ now = 0 /\ holder = "none" /\ heldUntil = 0
  /\ asked = 0 /\ lastAsk = 0 /\ judged = 0
  /\ turn = [pc |-> "idle", since |-> 0, upTo |-> 0]
  /\ request = None /\ waiting = None /\ hs = <<>>
  /\ replies = [r \in Replies |-> [st |-> "unused", at |-> 0, storedAt |-> 0, phone |-> FALSE]]

Held == holder # "none"
OpenExists == \E i \in 1..Len(hs) : hs[i].state = "open"
Live(r) == replies[r].st = "live"

\* personReplySince(since): a stored person's reply written since `since`, not failed nor deleted.
ReplySince(t) == {r \in Replies : Live(r) /\ replies[r].at >= t}

\* openHandoff: a new row, open as of `at`.
Open(at, via) == hs' = Append(hs, [state |-> "open", openedAt |-> at, by |-> "none", via |-> via, told |-> TRUE])

\* openWaiting (waiting-handoffs.ts), run in the hold's release transaction:
\* openUnlessAnswered as of the request.
OpenWaiting ==
  IF waiting = None THEN UNCHANGED hs
  ELSE IF OpenExists THEN UNCHANGED hs
  ELSE IF CheckAnswer /\ ReplySince(waiting) # {}
    THEN \E r \in ReplySince(waiting) :   \* recordAnsweredHandoff: closed, answered by r
           hs' = Append(hs, [state |-> "closed", openedAt |-> waiting, by |-> r, via |-> "waited", told |-> FALSE])
    ELSE Open(waiting, "waited")

\* reopenClosedBy (failed-replies.ts): newest first; one reopens when no reply
\* written since it opened is live and none to reception is open. A record
\* reception was never told of opens told then, or, while held, is dropped and
\* waits on that hold again (waiting-handoffs.ts openRecorded).
RECURSIVE Reopen(_, _, _, _)
Reopen(h, i, gone, held) ==
  IF i = 0 THEN h
  ELSE LET one == h[i]
           mine == one.state = "closed" /\ (one.by = gone \/ (one.by # "none" /\ replies'[one.by].st \in {"failed", "deleted"}))
           answered == \E r \in Replies : replies'[r].st = "live" /\ replies'[r].at >= one.openedAt
           kindOpen == \E j \in 1..Len(h) : h[j].state = "open"
       IN IF mine /\ ~answered /\ ~kindOpen
            THEN IF WaitAgain /\ ~one.told /\ held
                   THEN Reopen([h EXCEPT ![i].state = "dropped", ![i].by = "none"], i - 1, gone, held)
                   ELSE Reopen([h EXCEPT ![i].state = "open", ![i].by = "none", ![i].told = TRUE], i - 1, gone, held)
            ELSE Reopen(h, i - 1, gone, held)

\* A record dropped by this step waits on the hold, the newest request kept.
WaitDropped ==
  LET dropped == {hs'[i].openedAt : i \in {j \in 1..Len(hs) : hs'[j].state = "dropped" /\ hs[j].state # "dropped"}}
  IN waiting' = IF dropped = {} THEN waiting
                ELSE LET m == CHOOSE t \in dropped : \A u \in dropped : u <= t
                     IN IF m > waiting THEN m ELSE waiting

\* --- Actions -----------------------------------------------------------------

Tick == now < MaxTime /\ now' = now + 1 /\ UNCHANGED <<holder, heldUntil, asked, lastAsk, judged, turn, request, waiting, hs, replies>>

\* A patient's message arrives (whatsapp-messages.ts).
Ask == asked < MaxAsks /\ asked' = asked + 1 /\ lastAsk' = now
       /\ UNCHANGED <<now, holder, heldUntil, judged, turn, request, waiting, hs, replies>>

\* The turn claims the unjudged messages and calls the model (await).
Read == turn.pc = "idle" /\ judged < asked
        /\ turn' = [pc |-> "read", since |-> lastAsk, upTo |-> asked]
        /\ UNCHANGED <<now, holder, heldUntil, asked, lastAsk, judged, request, waiting, hs, replies>>

\* settleTurn's placeHandoff, or retryOrHandOff's modelUnavailable handoff
\* (turn-settling.ts, turn-retries.ts): the model wants a handoff to reception.
Settle ==
  /\ turn.pc = "read"
  /\ turn' = [turn EXCEPT !.pc = "idle"]
  /\ judged' = turn.upTo                                     \* only the messages it read
  /\ request' = turn.since
  /\ IF OpenExists THEN UNCHANGED <<hs, waiting>>   \* addsToOpen: none
     ELSE IF Wait /\ Held
       THEN /\ waiting' = IF Newest \/ waiting = None THEN turn.since ELSE waiting
            /\ UNCHANGED hs
       ELSE /\ UNCHANGED waiting                              \* openUnlessAnswered: opens as of now
            /\ IF CheckAnswer /\ ReplySince(turn.since) # {}
                 THEN /\ \E r \in ReplySince(turn.since) :
                           hs' = Append(hs, [state |-> "closed", openedAt |-> turn.since, by |-> r, via |-> "answered", told |-> FALSE])
                 ELSE Open(now, "opened")
  /\ UNCHANGED <<now, holder, heldUntil, asked, lastAsk, replies>>

\* takeOverConversation.
TakeOver == holder # "member" /\ holder' = "member" /\ heldUntil' = now + ReturnTime
            /\ UNCHANGED <<now, asked, lastAsk, judged, turn, request, waiting, hs, replies>>

\* returnConversation / returnDueConversations (conversation-holds.ts release).
Release ==
  /\ \/ holder = "member"                         \* the member gives it back
     \/ Held /\ heldUntil <= now                   \* the return alarm
  /\ holder' = "none" /\ heldUntil' = 0
  /\ OpenWaiting
  /\ waiting' = None
  /\ UNCHANGED <<now, asked, lastAsk, judged, turn, request, replies>>

\* sendPersonalReply: the member holding it starts a reply (writtenAt), then awaits Meta.
StartReply(r) ==
  /\ holder = "member" /\ replies[r].st = "unused"
  /\ replies' = [replies EXCEPT ![r] = [st |-> "sending", at |-> now, storedAt |-> now, phone |-> FALSE]]
  /\ UNCHANGED <<now, holder, heldUntil, asked, lastAsk, judged, turn, request, waiting, hs>>

\* Meta refuses it: nothing is stored.
Reject(r) ==
  /\ replies[r].st = "sending"
  /\ replies' = [replies EXCEPT ![r].st = "rejected"]
  /\ UNCHANGED <<now, holder, heldUntil, asked, lastAsk, judged, turn, request, waiting, hs>>

\* Meta accepts it: stored, settleReply closes every open handoff to reception
\* and runs the hold's time again if the writer still holds it.
Store(r) ==
  /\ replies[r].st = "sending"
  /\ replies' = [replies EXCEPT ![r].st = "live", ![r].storedAt = now]
  /\ hs' = [i \in 1..Len(hs) |-> IF hs[i].state = "open" THEN [hs[i] EXCEPT !.state = "closed", !.by = r] ELSE hs[i]]
  /\ heldUntil' = IF holder = "member" THEN now + ReturnTime ELSE heldUntil
  /\ UNCHANGED <<now, holder, asked, lastAsk, judged, turn, request, waiting>>

\* Meta's status turns failed later: settleFailedReplies.
Fail(r) ==
  /\ Live(r) /\ ~replies[r].phone
  /\ replies' = [replies EXCEPT ![r].st = "failed"]
  /\ hs' = Reopen(hs, Len(hs), r, holder # "none")
  /\ WaitDropped
  /\ UNCHANGED <<now, holder, heldUntil, asked, lastAsk, judged, turn, request>>

\* A reply typed on the phone, echoed by Meta with its own time t, maybe late
\* (phone-replies.ts): closes the open handoffs to reception opened by t, and
\* holdForThePhone holds it unless that time passed or a longer hold runs.
Phone(r) ==
  /\ replies[r].st = "unused"
  /\ \E t \in Times :
       /\ t <= now /\ now <= t + Late
       /\ replies' = [replies EXCEPT ![r] = [st |-> "live", at |-> t, storedAt |-> now, phone |-> TRUE]]
       /\ hs' = [i \in 1..Len(hs) |-> IF hs[i].state = "open" /\ hs[i].openedAt <= t
                                       THEN [hs[i] EXCEPT !.state = "closed", !.by = r] ELSE hs[i]]
       /\ LET until == t + ReturnTime
              longer == (holder = "phone" /\ heldUntil >= until) \/ (holder = "member" /\ heldUntil > until)
          IN IF until <= now \/ longer THEN UNCHANGED <<holder, heldUntil>>
             ELSE holder' = "phone" /\ heldUntil' = until
  /\ UNCHANGED <<now, asked, lastAsk, judged, turn, request, waiting>>

\* Staff delete a phone reply on WhatsApp: settleDeletedReply.
Delete(r) ==
  /\ Live(r) /\ replies[r].phone
  /\ replies' = [replies EXCEPT ![r].st = "deleted"]
  \* holdForThePhone(change.at), when that time has not passed
  /\ \E starts \in BOOLEAN :
       LET after == IF starts THEN "phone" ELSE holder
       IN /\ holder' = after
          /\ heldUntil' = IF starts THEN now + ReturnTime ELSE heldUntil
          /\ hs' = Reopen(hs, Len(hs), r, (IF HoldFirst THEN after ELSE holder) # "none")
  /\ WaitDropped
  /\ UNCHANGED <<now, asked, lastAsk, judged, turn, request>>

Next ==
  \/ Tick \/ Ask \/ Read \/ Settle \/ TakeOver \/ Release
  \/ \E r \in Replies : StartReply(r) \/ Reject(r) \/ Store(r) \/ Fail(r) \/ Phone(r) \/ Delete(r)

Spec == Init /\ [][Next]_vars

\* --- Properties --------------------------------------------------------------

\* Nothing in flight: no hold, no turn, no reply awaiting Meta, every message judged.
Quiet ==
  /\ ~Held /\ turn.pc = "idle" /\ judged = asked
  /\ \A r \in Replies : replies[r].st # "sending"

\* Leo's rule: a reply written since the request answered it.
AnsweredStrict == ReplySince(request) # {}
\* settleReply's existing rule: an inbox reply Meta accepted after the request
\* also answers it, though its send started before ("a handoff may have opened
\* while Meta answered", personal-replies.ts).
AnsweredLoose ==
  AnsweredStrict \/ \E r \in Replies : Live(r) /\ ~replies[r].phone /\ replies[r].storedAt >= request

NoLostRequest == Quiet /\ request # None /\ ~AnsweredLoose => OpenExists
\* Scoped to the rows #597 creates: a request decided when the hold ended
\* ("waited") or one a reply had answered when its turn settled ("answered").
\* A handoff a turn opened unheld ("opened") dates from its settling, and a
\* phone echo typed before that, or a reply already sending then, is judged
\* by the rules main had before #597 (see the header).
NoNeedlessHandoff ==
  Quiet /\ request # None /\ AnsweredStrict =>
    ~\E i \in 1..Len(hs) : hs[i].state = "open" /\ hs[i].via \in {"waited", "answered"}

\* Leo's rule (#597): while a person holds the conversation, no handoff to
\* reception opens for the first time; a failed or deleted reply may still
\* reopen one reception was told of.
NoOpenWhileHeld ==
  [][holder' # "none" =>
       \A i \in 1..Len(hs') : hs'[i].state = "open" =>
         (i <= Len(hs) /\ (hs[i].state = "open" \/ hs[i].told))]_vars

AtMostOneOpen == Cardinality({i \in 1..Len(hs) : hs[i].state = "open"}) <= 1
=============================================================================
