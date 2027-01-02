import type { Recipient, WhatsappUser } from "@underthing/contract";
import { and, eq, exists, gt, isNull, lte, not, or } from "drizzle-orm";

import { whatsappMessageStatuses } from "#/lib/whatsapp-messages.ts";
import type {
  IncomingWhatsappMessage,
  WhatsappEvents,
  WhatsappMessageStatus,
  WhatsappStatusUpdate,
  WhatsappTemplateStatusUpdate,
} from "#/lib/whatsapp-messages.ts";
import { phoneSpellings } from "#/lib/phones.ts";
import { present } from "#/lib/present.ts";
import { reactionType, takesBack } from "#/lib/reactions.ts";
import { templateCategoryOf } from "#/lib/whatsapp-templates.ts";
import { turnWaitOf } from "#/lib/turn-wait.ts";

import { inList } from "#/organization/database.ts";
import type { Database, Writer } from "#/organization/database.ts";
import { guardian, patient } from "#/organization/schema.ts";
import {
  conversation,
  conversationPatient,
  whatsappMessage,
} from "#/organization/whatsapp-schema.ts";
import { settleFailedReplies } from "#/organization/failed-replies.ts";
import { addsToOpen, openHandoffsOf } from "#/organization/handoffs.ts";
import { readOnArrival } from "#/organization/unread-messages.ts";
import { openOrWait } from "#/organization/waiting-handoffs.ts";
import { recordIfNotOlder } from "#/organization/event-times.ts";
import { storeNumberEvent } from "#/organization/whatsapp-limits.ts";
import { whatsappOn } from "#/organization/whatsapp-switch.ts";
import {
  storeTemplateCategory,
  storeTemplateStatus,
  warnOfRecategorizedTemplate,
  warnOfStoppedTemplate,
} from "#/organization/whatsapp-templates.ts";

// What Meta's webhook brings in (ADR-0010 § The webhook stores, the object's
// alarm acts): the Worker has checked Meta's signature and picked this
// organization from the phone number id; this module only stores, and sets
// the assistant's wait for its turn (`assistant.ts` runs it). Nothing here acts on a
// message or calls a model.

/** A WhatsApp user as Meta names them: by phone, by user id, or both (the contract's `WhatsappUser`). */
type NamedUser = Pick<WhatsappUser, "phone" | "userId"> & { username?: string | null };

function conversationBy(tx: Writer, column: "phone" | "userId", value: string | null) {
  if (value === null) {
    return undefined;
  }
  return tx
    .select({ id: conversation.id, phone: conversation.phone, userId: conversation.userId })
    .from(conversation)
    .where(eq(conversation[column], value))
    .get();
}

/**
 * The conversation with `user`, created on their first message: found by
 * Meta's user id first, then by phone (ADR-0020 § Who a message is from). An
 * event that names both fills in the one the conversation lacks, unless
 * another conversation has it already: the two stay apart. A phone another
 * user id had is a recycled number: the new user's conversation starts without
 * it, so it goes to reception, and sees nothing of the old one's.
 */
export function conversationWith(tx: Writer, user: NamedUser): string {
  const byPhone = conversationBy(tx, "phone", user.phone);
  // A phone another user id had is a recycled number: its conversation is not this user's.
  const recycled =
    user.userId !== null && Boolean(byPhone?.userId) && byPhone?.userId !== user.userId;
  const found = conversationBy(tx, "userId", user.userId) ?? (recycled ? undefined : byPhone);
  if (!found) {
    return tx
      .insert(conversation)
      .values({
        phone: recycled ? null : user.phone,
        userId: user.userId,
        username: user.username ?? null,
      })
      .returning({ id: conversation.id })
      .get().id;
  }
  fillIn(tx, found.id, user);
  return found.id;
}

/**
 * Fills in what Meta named `user` by and conversation `conversationId` lacks:
 * a phone or a user id no other conversation has, and the latest username.
 */
export function fillIn(tx: Writer, conversationId: string, user: NamedUser | null) {
  const row = tx
    .select({ phone: conversation.phone, userId: conversation.userId })
    .from(conversation)
    .where(eq(conversation.id, conversationId))
    .get();
  if (!row || !user) {
    return;
  }
  const fills = {
    ...(row.phone === null &&
      user.phone !== null &&
      !conversationBy(tx, "phone", user.phone) && { phone: user.phone }),
    ...(row.userId === null &&
      user.userId !== null &&
      !conversationBy(tx, "userId", user.userId) && { userId: user.userId }),
    ...(user.username && { username: user.username }),
  };
  if (Object.keys(fills).length > 0) {
    tx.update(conversation).set(fills).where(eq(conversation.id, conversationId)).run();
  }
}

/** The conversation's phone, or `null` for a user Meta named by no phone yet. */
export function conversationPhone(tx: Writer, conversationId: string) {
  return present(
    tx
      .select({ phone: conversation.phone })
      .from(conversation)
      .where(eq(conversation.id, conversationId))
      .get(),
    "The conversation is stored",
  ).phone;
}

/** Whom a message in `conversationId` goes to: Meta's user id when it has one, else its phone. */
export function recipientOf(tx: Writer, conversationId: string): Recipient {
  const row = present(
    tx
      .select({ phone: conversation.phone, userId: conversation.userId })
      .from(conversation)
      .where(eq(conversation.id, conversationId))
      .get(),
    "The conversation is stored",
  );
  // The user id follows the person to a new number; a phone may since be someone else's.
  if (row.userId !== null) {
    return { userId: row.userId };
  }
  return { phone: present(row.phone, "A conversation names its user by phone or by id") };
}

/**
 * The patients whose messages go to `phone`: through the guardian who is
 * their message contact, or to their own phone when no guardian is. A query,
 * to run with `.all()` or to pass to an `inList` as a subquery: a number may
 * reach more patients than one statement binds.
 */
export function patientsReachedAt(tx: Writer, phone: string) {
  const spellings = phoneSpellings(phone);
  const contactGuardian = (withPhone: boolean) =>
    tx
      .select({ id: guardian.id })
      .from(guardian)
      .where(
        and(
          eq(guardian.patientId, patient.id),
          eq(guardian.messageContact, true),
          withPhone ? inList(guardian.phone, spellings) : undefined,
        ),
      );
  return tx
    .select({ id: patient.id })
    .from(patient)
    .where(
      or(
        exists(contactGuardian(true)),
        and(inList(patient.phone, spellings), not(exists(contactGuardian(false)))),
      ),
    );
}

/**
 * Links the conversation to exactly the patients its number reaches now: one
 * registered or given this number as a contact joins, and one whose messages
 * went elsewhere leaves, so the number is never taken for theirs.
 */
export function linkPatients(tx: Writer, conversationId: string, phone: string) {
  const patients = patientsReachedAt(tx, phone).all();
  tx.delete(conversationPatient)
    .where(eq(conversationPatient.conversationId, conversationId))
    .run();
  // A row per insert, as `notify` inserts: the object's SQLite binds at most 100 parameters a query.
  for (const { id } of patients) {
    tx.insert(conversationPatient).values({ conversationId, patientId: id }).run();
  }
}

/**
 * Links again every conversation whose number reached `patientId` or may
 * reach them now (their own phone, or their contact guardian's), after a change to their
 * phone or message contact: a practitioner reads what the number says about
 * their appointments without waiting for its next message, and nothing more
 * through a number that no longer reaches the patient.
 */
export function relinkPatient(tx: Writer, patientId: string) {
  const phones = [
    ...tx.select({ phone: patient.phone }).from(patient).where(eq(patient.id, patientId)).all(),
    ...tx
      .select({ phone: guardian.phone })
      .from(guardian)
      .where(and(eq(guardian.patientId, patientId), eq(guardian.messageContact, true)))
      .all(),
  ].flatMap(({ phone }) => phoneSpellings(phone));
  const linked = tx
    .select({ id: conversationPatient.conversationId })
    .from(conversationPatient)
    .where(eq(conversationPatient.patientId, patientId));
  const conversations = tx
    .select({ id: conversation.id, phone: conversation.phone })
    .from(conversation)
    .where(or(inList(conversation.id, linked), inList(conversation.phone, phones)))
    .all();
  for (const { id, phone } of conversations) {
    if (phone !== null) {
      linkPatients(tx, id, phone);
    }
  }
}

/** The patient's reactions in `conversationId` to the message `reactsTo`, in SQL. */
function reactionsTo(conversationId: string, reactsTo: string) {
  return and(
    eq(whatsappMessage.conversationId, conversationId),
    eq(whatsappMessage.type, reactionType),
    eq(whatsappMessage.reactsTo, reactsTo),
  );
}

/**
 * Leaves the patient's reactions to the same message sent before `reaction`,
 * which replaced or took them back, for no turn to read: one still waiting
 * is judged as nothing, and a turn that read it meanwhile accepts no proposal
 * on it (`answeredMeanwhile` in `proposals.ts`). Says whether a reaction sent
 * after it is stored already, as when Meta delivers them out of order:
 * `reaction` is then replaced itself.
 */
function replaceReactions(
  tx: Writer,
  reaction: { conversationId: string; reactsTo: string; sentAt: number },
) {
  const to = reactionsTo(reaction.conversationId, reaction.reactsTo);
  tx.update(whatsappMessage)
    .set({ judgement: "notForPractitioner" })
    .where(and(to, isNull(whatsappMessage.judgement), lte(whatsappMessage.sentAt, reaction.sentAt)))
    .run();
  const later = tx
    .select({ id: whatsappMessage.id })
    .from(whatsappMessage)
    .where(and(to, gt(whatsappMessage.sentAt, reaction.sentAt)))
    .get();
  return later !== undefined;
}

/**
 * Hands the conversation of a user Meta named by no phone to reception, on
 * each message `messageId`, unless a handoff to reception is open (ADR-0020
 * § Who a message is from): their number is no patient's, and the assistant
 * never asks for one. While a person holds it, it waits on the hold
 * (`waiting-handoffs.ts`).
 */
function handToReception(tx: Writer, conversationId: string, messageId: string) {
  const wanted = { reason: "unknownNumber", forPractitioner: false, appointmentId: null } as const;
  if (addsToOpen(openHandoffsOf(tx, conversationId), wanted)) {
    openOrWait(tx, conversationId, wanted, [messageId]);
  }
}

function storeIncoming(tx: Writer, message: IncomingWhatsappMessage) {
  // Meta delivers a message again: it replaces nothing a second time, as a later reaction
  // sent in the same second, which Meta stamps alike.
  const again = tx
    .select({ id: whatsappMessage.id })
    .from(whatsappMessage)
    .where(eq(whatsappMessage.whatsappId, message.whatsappId))
    .get();
  if (again) {
    return { whatsappId: message.whatsappId, alreadyStored: true };
  }
  const conversationId = conversationWith(tx, message.from);
  const phone = conversationPhone(tx, conversationId);
  const replaced =
    message.reactsTo !== undefined &&
    replaceReactions(tx, { conversationId, ...message, reactsTo: message.reactsTo });
  // A reaction taken back or replaced is ignored: no turn reads it, and one taken back opens no window (`lastIncomingAt`).
  const ignored = takesBack(message) || replaced;
  const stored = tx
    .insert(whatsappMessage)
    .values({
      conversationId,
      whatsappId: message.whatsappId,
      direction: "incoming",
      type: message.type,
      text: message.text,
      payload: message.payload,
      reactsTo: message.reactsTo,
      repliesTo: message.repliesTo,
      buttonPayload: message.buttonPayload,
      sentAt: message.sentAt,
      seenAt: readOnArrival(tx, conversationId, message.sentAt),
      // A user named by no phone is no patient's: reception reads it, the assistant never does.
      judgement: ignored || phone === null ? "notForPractitioner" : undefined,
    })
    .returning({ id: whatsappMessage.id })
    .get();
  if (phone === null) {
    if (!ignored) {
      handToReception(tx, conversationId, stored.id);
    }
    return { whatsappId: message.whatsappId, alreadyStored: false };
  }
  linkPatients(tx, conversationId, phone);
  // With WhatsApp off no turn runs, and none is left waiting for it to come back.
  if (ignored || !whatsappOn()) {
    return { whatsappId: message.whatsappId, alreadyStored: false };
  }
  // Each message restarts the assistant's wait, so a burst gets one turn (`assistant.ts`),
  // and the message that closes it decides how long.
  tx.update(conversation)
    .set({ assistantDueAt: Date.now() + turnWaitOf(message) })
    .where(eq(conversation.id, conversationId))
    .run();
  return { whatsappId: message.whatsappId, alreadyStored: false, queuedIn: conversationId };
}

/** Whether `update` is newer than a message's stored status, by Meta's time, then by stage. */
function isNewer(
  update: WhatsappStatusUpdate,
  stored: { status: WhatsappMessageStatus | null; statusAt: number | null },
) {
  if (stored.status === null || stored.statusAt === null || stored.statusAt < update.at) {
    return true;
  }
  // Meta stamps in whole seconds, so `delivered` and `read` often share one.
  return (
    stored.statusAt === update.at &&
    whatsappMessageStatuses.indexOf(update.status) > whatsappMessageStatuses.indexOf(stored.status)
  );
}

/**
 * The sends each object is waiting on Meta's answer for, and the statuses
 * that arrived meanwhile for a message not stored yet: Meta can report a
 * message before the answer that names it reaches the object.
 */
const sendsByObject = new WeakMap<Database, { inFlight: number; early: WhatsappStatusUpdate[] }>();

function sendsIn(database: Database) {
  let sends = sendsByObject.get(database);
  if (!sends) {
    sends = { inFlight: 0, early: [] };
    sendsByObject.set(database, sends);
  }
  return sends;
}

/**
 * Runs `send`, a call to Meta whose message `storeOutgoing` stores after it;
 * a status for that message that arrives during the call is kept for it.
 * Only `sending.ts` calls the two, the one way a message leaves the number.
 */
export async function whileSending<T>(database: Database, send: () => Promise<T>) {
  const sends = sendsIn(database);
  if (sends.inFlight === 0) {
    // What no send stored since: statuses of messages sent outside the outbox.
    sends.early = [];
  }
  sends.inFlight += 1;
  try {
    return await send();
  } finally {
    sends.inFlight -= 1;
  }
}

/**
 * Stores a message the organization's number sent, in `conversationId`, with any status Meta reported for it before it was stored.
 */
export function storeOutgoing(
  database: Database,
  tx: Writer,
  message: {
    conversationId: string;
    whatsappId: string;
    type: string;
    text: string;
    payload: string;
    /** For an assistant reply: the communication rules' version it was written under. */
    rulesVersion?: number;
    /** For a member's reply from the inbox: who wrote it. */
    sentBy?: string;
    /** For a member's reply: when it was written. */
    writtenAt?: number;
  },
) {
  const stored = tx
    .insert(whatsappMessage)
    .values({
      conversationId: message.conversationId,
      whatsappId: message.whatsappId,
      direction: "outgoing",
      type: message.type,
      text: message.text,
      payload: message.payload,
      sentAt: Date.now(),
      rulesVersion: message.rulesVersion,
      sentBy: message.sentBy,
      writtenAt: message.writtenAt,
    })
    .returning({ id: whatsappMessage.id })
    .get();
  const sends = sendsIn(database);
  const early = sends.early.filter((update) => update.whatsappId === message.whatsappId);
  sends.early = sends.early.filter((update) => update.whatsappId !== message.whatsappId);
  for (const update of early) {
    storeStatus(database, tx, update);
  }
  return stored;
}

/**
 * Puts `update` on the outgoing message it names, unless that message already
 * has a later status: Meta does not promise to deliver statuses in order. An
 * id no outgoing message has is kept while a send waits on Meta, for the
 * message it may be, and ignored otherwise.
 */
function storeStatus(database: Database, tx: Writer, update: WhatsappStatusUpdate) {
  const target = and(
    eq(whatsappMessage.whatsappId, update.whatsappId),
    eq(whatsappMessage.direction, "outgoing"),
  );
  const stored = tx
    .select({ status: whatsappMessage.status, statusAt: whatsappMessage.statusAt })
    .from(whatsappMessage)
    .where(target)
    .get();
  if (!stored) {
    const sends = sendsIn(database);
    if (sends.inFlight > 0) {
      sends.early.push(update);
    }
    return { whatsappId: update.whatsappId, updated: false };
  }
  if (!isNewer(update, stored)) {
    return { whatsappId: update.whatsappId, updated: false };
  }
  tx.update(whatsappMessage)
    .set({ status: update.status, statusAt: update.at })
    .where(target)
    .run();
  return { whatsappId: update.whatsappId, updated: true };
}

/** Puts `update` on its template, and warns the admins when the version stopped going. */
function storeTemplateUpdate(tx: Writer, update: WhatsappTemplateStatusUpdate) {
  if (!recordIfNotOlder(tx, `templateStatus:${update.metaId}`, update.at)) {
    return { metaId: update.metaId, updated: false };
  }
  const { changed, ...stored } = storeTemplateStatus(tx, update);
  if (changed) {
    warnOfStoppedTemplate(tx, changed, update);
  }
  return stored;
}

/**
 * Stores one webhook call's events in one transaction: each incoming message
 * once by its WhatsApp id, in its number's conversation, linked to the
 * patients that number is the message contact of; each status update on
 * the outgoing message it names; each template's status and category on its
 * template; and Meta's news about the number (`whatsapp-limits.ts`). A
 * template or a number Meta stopped warns every admin in the same transaction.
 */
export function storeWhatsappEvents(database: Database, events: WhatsappEvents) {
  return database.transaction((tx) => {
    const incoming = events.messages.map((message) => storeIncoming(tx, message));
    const stored = {
      ok: true as const,
      messages: incoming.map(({ whatsappId, alreadyStored }) => ({ whatsappId, alreadyStored })),
      /** The conversations whose turn the messages queued, each once. */
      queued: [...new Set(incoming.flatMap(({ queuedIn }) => queuedIn ?? []))],
      statuses: events.statuses.map((update) => storeStatus(database, tx, update)),
      templateStatuses: events.templateStatuses.map((update) => storeTemplateUpdate(tx, update)),
    };
    // A reply whose status just turned failed reopens the handoff it closed.
    settleFailedReplies(
      tx,
      events.statuses
        .filter((update, index) => update.status === "failed" && stored.statuses[index]?.updated)
        .map((update) => update.whatsappId),
    );
    for (const update of events.templateCategories) {
      // A category mirana does not know changes nothing, so it records no time.
      const known = templateCategoryOf(update.category) !== null;
      if (!known || !recordIfNotOlder(tx, `templateCategory:${update.metaId}`, update.at)) {
        continue;
      }
      const changed = storeTemplateCategory(tx, update);
      if (changed) {
        warnOfRecategorizedTemplate(tx, changed);
      }
    }
    for (const event of events.numberEvents) {
      storeNumberEvent(tx, event);
    }
    return stored;
  });
}
