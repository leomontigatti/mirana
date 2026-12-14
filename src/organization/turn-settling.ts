import { and, eq, isNull } from "drizzle-orm";

import { isOneOf } from "#/lib/is-one-of.ts";
import { present } from "#/lib/present.ts";

import { inList } from "#/organization/database.ts";
import type { Database, Writer } from "#/organization/database.ts";
import { addMediaToOpen, coveredByOpen, openHandoff } from "#/organization/handoffs.ts";
import type { HandoffWanted } from "#/organization/handoffs.ts";
import { notify } from "#/organization/notifications.ts";
import { holdForOptOut } from "#/organization/opt-out-holds.ts";
import { handoffWanted, unansweredReasons } from "#/organization/turn-handoffs.ts";
import type { Judgement, TurnToSort } from "#/organization/turn-handoffs.ts";
import type { SettledTurn } from "#/organization/turn-answer.ts";
import { conversation, whatsappMessage } from "#/organization/whatsapp-schema.ts";
import { isHeld } from "#/organization/held.ts";
import { patientsReachedAt } from "#/organization/whatsapp-messages.ts";
import { openOrWait } from "#/organization/waiting-handoffs.ts";

// Settling a judged turn of the patient assistant (`assistant.ts`,
// docs/domain/assistant.md § Handoff): its judgement stored, the handoff it
// calls for opened, and what the patient is told, in one transaction.

/** A turn the model judged, with the conversation as it read it. */
export interface JudgedTurn extends TurnToSort {
  conversationId: string;
  read: TurnToSort["read"] & { phone: string; unjudged: { id: string; text: string | null }[] };
  judgement: Judgement;
}

/**
 * Stores the turn's judgement on the messages it judged: for the
 * practitioner when the turn wants a handoff to the practitioner, whether it
 * opens now or one is open already. A message that arrived meanwhile is left for the next turn.
 */
function storeJudgement(tx: Writer, turn: JudgedTurn, forPractitioner: boolean) {
  const judgement = forPractitioner ? "forPractitioner" : "notForPractitioner";
  tx.update(whatsappMessage)
    .set({ judgement, emergency: turn.judgement.emergency })
    .where(
      and(
        inList(
          whatsappMessage.id,
          turn.read.unjudged.map((message) => message.id),
        ),
        isNull(whatsappMessage.judgement),
      ),
    )
    .run();
}

/**
 * Settles the judged turn in one transaction: stores the judgement, counts a
 * misunderstanding, opens the handoff it calls for, notifies an opt-out, and
 * says what the patient is told. While a member holds the conversation the
 * assistant is silent in it. A handoff it opens to the practitioner says so,
 * one to reception says nothing; one of a kind already open opens nothing,
 * and the patient is told that a person has it.
 */
export function settleTurn(
  database: Database,
  judged: Omit<JudgedTurn, "reachedNow">,
): SettledTurn {
  const reachedNow = patientsReachedAt(database, judged.read.phone)
    .all()
    .map((one) => one.id);
  const turn = { ...judged, reachedNow };
  const wanted = handoffWanted(turn);
  return database.transaction((tx) => {
    storeJudgement(tx, turn, wanted?.forPractitioner === true);
    const misunderstood = !wanted && !turn.judgement.understood;
    tx.update(conversation)
      .set({ misunderstandings: misunderstood ? turn.read.misunderstandings + 1 : 0 })
      .where(eq(conversation.id, turn.conversationId))
      .run();
    const opened = wanted ? placeHandoff(tx, turn, wanted) : null;
    // The turn judges its burst as one: the opt-out is decided under its newest words.
    // As the model reads them: a voice note nobody could make out holds no words.
    const words = turn.read.unjudged.filter((message) => message.text);
    const optOutMessageId = present(
      words.at(-1) ?? turn.read.unjudged.at(-1),
      "A turn judges at least one message",
    ).id;
    const optOutAsked =
      turn.judgement.optOut && holdForOptOut(tx, turn.read.phone, optOutMessageId).length > 0;
    return {
      settled: outcomeOf(tx, turn, { opened, wanted, optOutAsked }),
      practitioner: opened?.practitioner ?? null,
      changed: turn.applied.length > 0,
      toReception: opened !== null && wanted?.forPractitioner === false,
    };
  });
}

/**
 * Opens the handoff `wanted`, unless the conversation's open handoffs cover it,
 * where its media join the open one; one to reception waits while a person
 * holds the conversation (`waiting-handoffs.ts`).
 */
function placeHandoff(tx: Writer, turn: JudgedTurn, wanted: HandoffWanted) {
  if (coveredByOpen(tx, turn.conversationId, wanted)) {
    addMediaToOpen(tx, turn.conversationId, wanted.detail?.media ?? []);
    return null;
  }
  if (wanted.forPractitioner) {
    return openHandoff(tx, turn.conversationId, wanted);
  }
  return openOrWait(
    tx,
    turn.conversationId,
    wanted,
    turn.read.unjudged.map((message) => message.id),
  );
}

/**
 * What the settled turn tells the patient. An emergency is answered whatever
 * is open, and while a member holds the conversation too, who is told at
 * once: nobody may be reading yet. Otherwise a member's hold keeps the
 * assistant silent. A handoff to reception says nothing of what it hands
 * off: only of a change the same turn made, in the model's words.
 */
function outcomeOf(
  tx: Writer,
  turn: JudgedTurn,
  settling: { opened: unknown; wanted: HandoffWanted | null; optOutAsked: boolean },
): SettledTurn["settled"] {
  const held = isHeld(tx, turn.conversationId);
  if (turn.judgement.emergency) {
    // A member holding it is told; the phone has nobody to tell, and the
    // emergency's handoff to the practitioner tells them.
    const holder = held ? heldBy(tx, turn.conversationId) : null;
    if (holder) {
      notify(tx, [holder], { kind: "emergency", conversationId: turn.conversationId });
    }
    return "emergency";
  }
  if (held) {
    return "silent";
  }
  if (settling.opened) {
    if (settling.wanted?.forPractitioner) {
      return "toPractitioner";
    }
    return turn.applied.length > 0 ? "answered" : "handedOff";
  }
  if (turn.unintelligible) {
    return "unintelligible";
  }
  // The fixed reply says the team is told: only with a patient to turn off.
  if (settling.optOutAsked) {
    return "optOutAsked";
  }
  return settling.wanted && repeatsTopic(settling.wanted) ? "alreadyHandedOff" : "answered";
}

/**
 * Whether a handoff the turn wanted, which one already open covers, is the
 * patient asking again about its topic. A number with nothing booked, or of
 * no patient, or misunderstood, wants one every turn: what it writes next is
 * no repeat.
 */
function repeatsTopic(wanted: HandoffWanted) {
  return !isOneOf(unansweredReasons, wanted.reason);
}

/** The member who holds `conversationId`, or `null` while the assistant or the practice's phone does. */
function heldBy(tx: Writer, conversationId: string) {
  const row = tx
    .select({ heldBy: conversation.heldBy })
    .from(conversation)
    .where(eq(conversation.id, conversationId))
    .get();
  return row?.heldBy ?? null;
}
