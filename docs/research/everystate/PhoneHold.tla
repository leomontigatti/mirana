------------------------------ MODULE PhoneHold ------------------------------
(* The practice's phone holding a conversation against the assistant's reply  *)
(* (mirana, ADR-0020). Promises: once a reply typed on the phone is stored,   *)
(* at most the one assistant part already at Meta still reaches the patient;  *)
(* the phone's hold never runs shorter than the latest reply typed there      *)
(* promised; the return job never gives a hold back before its time; once a   *)
(* person replied, by the phone or the inbox, at most the part already at     *)
(* Meta still goes, though the conversation was given back meanwhile; a late  *)
(* echo never takes a hold a member took after it was typed.                  *)
(* One action = one stretch of code with no await (the object runs it         *)
(* without interleaving).                                                    *)
(* Run: pnpm model-check -config docs/research/everystate/PhoneHold.cfg       *)
(*      docs/research/everystate/PhoneHold.tla  (passes: 6,940 distinct      *)
(* states). The PhoneHoldNo*.cfg mutants each fail one invariant (exit 12).   *)
(* Leaves out: the turn's own handoffs, late replies, the emergency reply.   *)
EXTENDS Naturals

CONSTANTS
  Parts,          \* parts of the assistant's reply (splitReply: up to 3)
  ReturnTime,     \* the admin's return time, in ticks (returnAfterHours)
  MaxTime,        \* the clock's bound
  SentAts,        \* Meta's times the phone's replies may carry
  CheckEachPart,  \* TRUE: mayGo() read before each part (turn-replies.ts sendReply)
  KeepLater,      \* TRUE: an echo never shortens a hold already running (phone-replies.ts holdForThePhone)
  CheckReplied    \* TRUE: no part goes once a person replied since the outlet opened (turn-replies.ts whatsappOutlet)

VARIABLES
  now,        \* Date.now()
  holder,     \* conversation.heldBy / heldByPhone: "assistant" | "member" | "phone"
  heldUntil,  \* conversation.heldUntil
  promised,   \* the latest heldUntil a stored echo asked for since the phone took it
  pc,         \* the turn's sendReply: "part" | "await" | "done"
  left,       \* parts not sent yet
  afterHold,  \* parts Meta accepted while the conversation was held, since its hold began
  stored,     \* echoes stored (by their Meta time), so a redelivery is skipped
  earlyReturn,\* the return job gave a hold back before heldUntil
  replied,    \* a person replied since the turn's outlet opened (personReplies changed)
  afterReply, \* parts Meta accepted that started after a person replied
  memberAt,   \* when the holding member last took it or replied
  overridden  \* an echo typed before memberAt took the member's hold

vars == <<now, holder, heldUntil, promised, pc, left, afterHold, stored, earlyReturn,
          replied, afterReply, memberAt, overridden>>
others == <<replied, afterReply, memberAt, overridden>>

TypeOK ==
  /\ now \in 0..MaxTime
  /\ holder \in {"assistant", "member", "phone"}
  /\ heldUntil \in 0..(MaxTime + ReturnTime)
  /\ pc \in {"part", "await", "done"}
  /\ left \in 0..Parts
  /\ afterHold \in 0..Parts
  /\ stored \subseteq SentAts
  /\ replied \in BOOLEAN /\ afterReply \in 0..Parts /\ memberAt \in 0..MaxTime

Init ==
  /\ now = 0 /\ holder = "assistant" /\ heldUntil = 0 /\ promised = 0
  /\ pc = "part" /\ left = Parts /\ afterHold = 0 /\ stored = {}
  /\ earlyReturn = FALSE
  /\ replied = FALSE /\ afterReply = 0 /\ memberAt = 0 /\ overridden = FALSE

Tick == /\ now < MaxTime /\ now' = now + 1
        /\ UNCHANGED <<holder, heldUntil, promised, pc, left, afterHold, stored, earlyReturn>>
        /\ UNCHANGED others

\* turn-replies.ts sendReply: after the typing pause, mayGo() (maySend -> reach, isHeld)
\* then send() -> reachOf -> callMeta, with no await between: one step.
StartPart ==
  /\ pc = "part" /\ left > 0
  /\ IF CheckEachPart /\ (holder # "assistant" \/ (CheckReplied /\ replied))
       THEN pc' = "done" /\ left' = left /\ UNCHANGED afterReply
       ELSE pc' = "await" /\ left' = left - 1
            /\ afterReply' = IF replied THEN afterReply + 1 ELSE afterReply
  /\ UNCHANGED <<now, holder, heldUntil, promised, afterHold, stored, earlyReturn>>
  /\ UNCHANGED <<replied, memberAt, overridden>>

\* sending.ts send: Meta accepts after the await; the part reaches the patient.
Accepted ==
  /\ pc = "await"
  /\ pc' = IF left > 0 THEN "part" ELSE "done"
  /\ afterHold' = IF holder # "assistant" THEN afterHold + 1 ELSE afterHold
  /\ UNCHANGED <<now, holder, heldUntil, promised, left, stored, earlyReturn>>
  /\ UNCHANGED others

\* phone-replies.ts storePhoneReply, in one transaction: skipped when stored; holds
\* for the phone until sentAt + ReturnTime unless that has passed, never shorter
\* than the phone's hold already runs.
Echo(t) ==
  /\ t <= now
  /\ IF t \in stored
       THEN UNCHANGED <<holder, heldUntil, promised, stored, replied, overridden>>
       ELSE /\ stored' = stored \cup {t}
            /\ replied' = TRUE
            /\ LET until == t + ReturnTime
                   runsLonger == \/ holder = "phone" /\ heldUntil >= until
                                 \/ holder = "member" /\ heldUntil > until IN
               IF until <= now \/ (KeepLater /\ runsLonger)
                 THEN UNCHANGED <<holder, heldUntil, promised, overridden>>
                 ELSE /\ holder' = "phone" /\ heldUntil' = until
                      /\ promised' = IF holder = "phone" /\ promised > until THEN promised ELSE until
                      /\ overridden' = (overridden \/ (holder = "member" /\ t < memberAt))
  /\ UNCHANGED <<now, pc, left, afterHold, earlyReturn, afterReply, memberAt>>

\* conversation-holds.ts takeOverConversation.
TakeOver ==
  /\ holder' = "member" /\ heldUntil' = now + ReturnTime /\ promised' = 0 /\ memberAt' = now
  /\ UNCHANGED <<now, pc, left, afterHold, stored, earlyReturn, replied, afterReply, overridden>>

\* conversation-holds.ts replyToConversation, then personal-replies.ts settleReply:
\* the member's reply is stored and renews their hold.
MemberReply ==
  /\ holder = "member"
  /\ replied' = TRUE /\ heldUntil' = now + ReturnTime /\ memberAt' = now
  /\ UNCHANGED <<now, holder, promised, pc, left, afterHold, stored, earlyReturn, afterReply, overridden>>

\* conversation-holds.ts returnConversation: the member's own hold, or the phone's.
GiveBack ==
  /\ holder \in {"member", "phone"}
  /\ holder' = "assistant" /\ heldUntil' = 0 /\ promised' = 0 /\ afterHold' = 0
  /\ UNCHANGED <<now, pc, left, stored, earlyReturn>>
  /\ UNCHANGED others

\* conversation-holds.ts returnDueConversations: reads and releases the ended holds in one stretch.
ReturnJob ==
  /\ holder # "assistant" /\ heldUntil <= now
  /\ earlyReturn' = (earlyReturn \/ now < heldUntil)
  /\ holder' = "assistant" /\ heldUntil' = 0 /\ promised' = 0 /\ afterHold' = 0
  /\ UNCHANGED <<now, pc, left, stored>>
  /\ UNCHANGED others

Next ==
  \/ Tick \/ StartPart \/ Accepted \/ TakeOver \/ MemberReply \/ GiveBack \/ ReturnJob
  \/ \E t \in SentAts : Echo(t)

Spec == Init /\ [][Next]_vars

\* Once the phone or a member holds it, only the part already at Meta still goes.
AtMostOnePartAfterHold == afterHold <= 1
\* The phone's hold runs to the latest time a reply typed there asked for.
PhoneHoldNotShortened == holder = "phone" => heldUntil = promised
NoEarlyReturn == ~earlyReturn
\* Once a person replied, no part starts: the one already at Meta started before.
NoPartAfterReply == afterReply = 0
\* A late echo leaves a member the hold they took, or renewed, after it was typed.
MemberHoldKept == ~overridden
=============================================================================
