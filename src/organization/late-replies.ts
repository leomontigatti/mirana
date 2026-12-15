import type { Recipient } from "@underthing/contract";
import { and, asc, eq, gte, isNull, ne, or, sql } from "drizzle-orm";

import { lateReplyChanceMs, lateReplyReferenceSchema } from "#/lib/conversation-holds.ts";
import type { LateReplyReference } from "#/lib/conversation-holds.ts";
import { isWindowOpen } from "#/lib/conversation-window.ts";
import { errorClass, log } from "#/lib/log.ts";
import { eventKindTemplates } from "#/lib/outbox.ts";
import { fillTemplate } from "#/lib/template-filling.ts";
import type { OutboxDropReason } from "#/lib/outbox.ts";

import { recordAudit } from "#/organization/audit.ts";
import type { Answerer } from "#/organization/conversation-access.ts";
import { organizationName } from "#/organization/members.ts";
import { inList } from "#/organization/database.ts";
import type { Database, Writer } from "#/organization/database.ts";
import type { WhatsappCloud } from "#/organization/whatsapp-cloud.ts";
import type { Acting } from "#/organization/members.ts";
import { notifiedPatientOf, notify } from "#/organization/notifications.ts";
import { settleReply } from "#/organization/personal-replies.ts";
import { patient } from "#/organization/schema.ts";
import { lateReply } from "#/organization/late-reply-schema.ts";
import { conversation, outboxMessage, whatsappMessage } from "#/organization/whatsapp-schema.ts";
import { reach, send } from "#/organization/sending.ts";
import { approvedVersion } from "#/organization/whatsapp-templates.ts";
import { patientsReachedAt, recipientOf } from "#/organization/whatsapp-messages.ts";
import { lastIncomingAt } from "#/organization/last-incoming.ts";
import type { Job } from "#/organization/jobs.ts";

// A person's reply written after the conversation's window closed
// (docs/domain/assistant.md § Handoff): stored, and the patient gets the
// reopen template, `reabrir_conversacion`, through the outbox. The reply goes
// as its writer wrote it once the patient writes again, whether or not the
// template went first. The replies written before the patient answers wait
// behind the same template, and get it again when the window the answer
// opened closed before they could go. If the patient has not answered within
// `lateReplyChanceMs` of the reply, or of the template when it went later, or
// the template could not go or Meta reports it failed, the writer is told the
// reply was not delivered. Until the patient answers, its writer may withdraw it. The reply itself never goes into the template.

/**
 * The first names of the patients `phone` reaches who accept WhatsApp, as the
 * reopen template greets them; `null` when there is none to send it to.
 */
function greetedAt(tx: Writer, phone: string) {
  const names = tx
    .select({ firstName: patient.firstName, chosenName: patient.chosenName })
    .from(patient)
    .where(and(inList(patient.id, patientsReachedAt(tx, phone)), eq(patient.whatsappConsent, true)))
    .orderBy(asc(patient.firstName))
    .all()
    .map((one) => one.chosenName ?? one.firstName);
  if (names.length <= 1) {
    return names[0] ?? null;
  }
  return `${names.slice(0, -1).join(", ")} y ${names.at(-1)}`;
}

/**
 * Stores `reply`, written by `writer` after the window of its conversation
 * closed, behind the reopen template: the one already waiting for the
 * patient's answer, or a new one queued now. Refused, storing nothing, when
 * no patient the number reaches accepts WhatsApp, so no template may go.
 */
export function queueLateReply(
  database: Database,
  writer: Answerer,
  reply: { conversationId: string; phone: string | null; text: string },
  /** More writes, in its transaction. */
  settle: (tx: Writer) => void = () => {},
) {
  const { conversationId } = reply;
  return database.transaction((tx) => {
    if (!approvedVersion(database, eventKindTemplates.reopenConversation)) {
      return { ok: false as const, reason: "noReopenTemplate" as const };
    }
    // A user Meta names by no phone is no patient's, and so gave no consent to a template.
    const { phone } = reply;
    if (phone === null || !greetedAt(tx, phone)) {
      return { ok: false as const, reason: "cannotReopen" as const };
    }
    const reopenId = reopenFor(tx, conversationId);
    tx.insert(lateReply)
      .values({
        conversationId,
        writtenBy: writer.memberId,
        text: reply.text,
        keepsRecords: writer.keepsRecords,
        patientIds: reachedIds(tx, phone),
        reopenId,
      })
      .run();
    settle(tx);
    return { ok: true as const };
  });
}

/**
 * The reopen template a late reply of `conversationId` waits behind: one an
 * earlier reply still waits behind, queued since the patient last wrote (a
 * reply keeps its own chance, `chanceEndsAt`) and not reported failed by
 * Meta; otherwise a new one, queued now.
 */
function reopenFor(tx: Writer, conversationId: string) {
  const since = lastIncomingAt(tx, conversationId) ?? 0;
  const waiting = tx
    .select({ reopenId: lateReply.reopenId })
    .from(lateReply)
    .innerJoin(outboxMessage, eq(outboxMessage.id, lateReply.reopenId))
    .leftJoin(whatsappMessage, eq(whatsappMessage.id, outboxMessage.whatsappMessageId))
    .where(
      and(
        eq(lateReply.conversationId, conversationId),
        eq(lateReply.state, "waiting"),
        inList(outboxMessage.state, ["queued", "sent"]),
        gte(outboxMessage.createdAt, since),
        or(isNull(whatsappMessage.status), ne(whatsappMessage.status, "failed")),
      ),
    )
    .get();
  return (
    waiting?.reopenId ??
    tx
      .insert(outboxMessage)
      .values({
        kind: "reopenConversation",
        templateId: eventKindTemplates.reopenConversation,
        conversationId,
        dueAt: Date.now(),
      })
      .returning({ id: outboxMessage.id })
      .get().id
  );
}

/** The patients `phone` reaches now, by id. */
function reachedIds(tx: Writer, phone: string) {
  return patientsReachedAt(tx, phone)
    .all()
    .map((one) => one.id);
}

/**
 * The queued reopen template `outboxId` as it would go now (`outbox.ts`): to
 * whom its conversation's replies go (`recipientOf`), greeting the patients
 * its phone reaches who accept WhatsApp;
 * dropped when the patient wrote meanwhile, so the replies go without it, or
 * when no patient is left to send it to. `null` once it is not queued.
 */
export function reopenToSend(
  database: Database,
  outboxId: string,
): { drop: OutboxDropReason } | { drop: null; to: Recipient; paciente: string } | null {
  const queued = database
    .select({ conversationId: conversation.id, phone: conversation.phone })
    .from(outboxMessage)
    .innerJoin(conversation, eq(conversation.id, outboxMessage.conversationId))
    .where(and(eq(outboxMessage.id, outboxId), eq(outboxMessage.state, "queued")))
    .get();
  if (!queued) {
    return null;
  }
  if (isWindowOpen(lastIncomingAt(database, queued.conversationId), Date.now())) {
    return { drop: "answered" };
  }
  const { phone } = queued;
  const paciente = phone === null ? null : greetedAt(database, phone);
  // The consent is the phone's; the template goes where replies go, the user id first.
  return phone !== null && paciente
    ? { drop: null, to: recipientOf(database, queued.conversationId), paciente }
    : { drop: "noConsent" };
}

/** The reopen template of `conversationId` not sent yet, as the patient will read it, for the inbox. */
export interface QueuedReopen {
  id: string;
  queuedAt: number;
  text: string;
}

/**
 * The reopen template `conversationId`'s late replies wait behind while it is
 * queued, filled as it would go now; `null` once it went, or when it would
 * be dropped instead (`reopenToSend`). Sent, it is one of the messages.
 */
export function queuedReopenShown(database: Database, conversationId: string): QueuedReopen | null {
  const queued = database
    .select({ id: outboxMessage.id, queuedAt: outboxMessage.createdAt })
    .from(outboxMessage)
    .where(
      and(
        eq(outboxMessage.conversationId, conversationId),
        eq(outboxMessage.kind, "reopenConversation"),
        eq(outboxMessage.state, "queued"),
      ),
    )
    .get();
  const toSend = queued && reopenToSend(database, queued.id);
  const version = approvedVersion(database, eventKindTemplates.reopenConversation);
  if (!queued || !toSend || toSend.drop || !version) {
    return null;
  }
  return {
    ...queued,
    text: fillTemplate(version.body, {
      paciente: toSend.paciente,
      organizacion: organizationName(database),
    }).text,
  };
}

/** Every late reply still waiting, oldest first, with its template's progress. */
function waitingReplies(database: Database) {
  return database
    .select({
      id: lateReply.id,
      conversationId: lateReply.conversationId,
      phone: conversation.phone,
      writtenBy: lateReply.writtenBy,
      text: lateReply.text,
      keepsRecords: lateReply.keepsRecords,
      patientIds: lateReply.patientIds,
      createdAt: lateReply.createdAt,
      reopenId: lateReply.reopenId,
      reopenQueuedAt: outboxMessage.createdAt,
      reopenState: outboxMessage.state,
      reopenSentAt: whatsappMessage.sentAt,
      /** When the template was counted sent: its time when the channel could not tell whether it went, and stored no message. */
      reopenCountedAt: outboxMessage.updatedAt,
      reopenStatus: whatsappMessage.status,
    })
    .from(lateReply)
    .innerJoin(conversation, eq(conversation.id, lateReply.conversationId))
    .innerJoin(outboxMessage, eq(outboxMessage.id, lateReply.reopenId))
    .leftJoin(whatsappMessage, eq(whatsappMessage.id, outboxMessage.whatsappMessageId))
    .where(eq(lateReply.state, "waiting"))
    .orderBy(asc(lateReply.createdAt), asc(sql`${lateReply}.rowid`))
    .all();
}

type Waiting = ReturnType<typeof waitingReplies>[number];

/**
 * When `waiting` stops waiting for the patient without an answer: its
 * chance after it was written, or after its template went if that was later,
 * so a reply joining an older template still gets the whole of it; a
 * template that cannot go (Meta paused it, or the number is held) waits out
 * the same chance. At once when the template was dropped or failed, before
 * it went or once Meta reported it failed (the patient blocked the number, say).
 */
function chanceEndsAt(waiting: Waiting) {
  if (
    waiting.reopenState === "dropped" ||
    waiting.reopenState === "failed" ||
    waiting.reopenStatus === "failed"
  ) {
    return Date.now();
  }
  const wentAt =
    waiting.reopenSentAt ?? (waiting.reopenState === "sent" ? waiting.reopenCountedAt : 0);
  return Math.max(wentAt, waiting.createdAt) + lateReplyChanceMs;
}

/**
 * When the object's alarm should next settle a late reply: at once for one
 * the patient answered, while the number may send (when a hold of Meta's ends,
 * if it ends by time), and for one whose window that answer opened closed
 * first; otherwise when its template's chance ends.
 */
function nextLateReplyAlarm(database: Database, cloud: WhatsappCloud): number | null {
  const now = Date.now();
  const due = waitingReplies(database).map((one) => {
    const lastIncoming = lastIncomingAt(database, one.conversationId);
    if (!isWindowOpen(lastIncoming, now)) {
      return missedWindow(one, lastIncoming) ? now : chanceEndsAt(one);
    }
    const reached = reach(database, cloud);
    if (reached.ok) {
      return now;
    }
    return reached.reason === "numberHeld" ? reached.until : null;
  });
  const times = due.filter((at) => at !== null);
  return times.length > 0 ? Math.min(...times) : null;
}

/**
 * Marks `waiting` not delivered, or `unconfirmed` when Meta may have taken
 * it, and tells its writer, once; a template it alone waited behind is
 * dropped, for `reason`: `answered` when the patient wrote, so the template
 * had nothing left to reopen. The mark holds even when dropping the template
 * or telling its writer throws, so the alarm never settles it again.
 */
function notDelivered(
  database: Writer,
  waiting: Waiting,
  reason: "answered" | "replyNotDelivered",
  state: "notDelivered" | "unconfirmed" = "notDelivered",
) {
  database.transaction((tx) => {
    const marked = tx
      .update(lateReply)
      .set({ state })
      .where(and(eq(lateReply.id, waiting.id), eq(lateReply.state, "waiting")))
      .returning({ id: lateReply.id })
      .get();
    if (!marked) {
      return;
    }
    try {
      tx.transaction((inner) => dropUnneededReopen(inner, waiting, reason));
    } catch (error) {
      log.error("late-reply", "dropping a late reply's template threw", {
        lateReplyId: waiting.id,
        error: errorClass(error),
      });
    }
    try {
      tx.transaction((inner) =>
        notify(inner, [waiting.writtenBy], {
          kind: state === "unconfirmed" ? "replyUnconfirmed" : "replyNotDelivered",
          conversationId: waiting.conversationId,
          patientId: notifiedPatientOf(inner, waiting.conversationId),
        }),
      );
    } catch (error) {
      log.error("late-reply", "telling a late reply's writer threw", {
        lateReplyId: waiting.id,
        error: errorClass(error),
      });
    }
  });
}

/** Drops the reopen template of `leaving` while it is queued and no other reply waits behind it. */
function dropUnneededReopen(
  tx: Writer,
  leaving: { id: string; reopenId: string },
  reason: "answered" | "replyNotDelivered" | "replyWithdrawn",
) {
  const { reopenId } = leaving;
  const stillWaiting = tx
    .select({ id: lateReply.id })
    .from(lateReply)
    .where(
      and(
        eq(lateReply.reopenId, reopenId),
        eq(lateReply.state, "waiting"),
        ne(lateReply.id, leaving.id),
      ),
    )
    .get();
  if (!stillWaiting) {
    tx.update(outboxMessage)
      .set({ state: "dropped", dropReason: reason })
      .where(and(eq(outboxMessage.id, reopenId), eq(outboxMessage.state, "queued")))
      .run();
  }
}

/**
 * Withdraws `acting`'s own late reply while it waits for the patient, who has
 * not answered: it never goes, and a template it alone waited behind that has
 * not gone is dropped. Once the patient answered, the alarm sends it, so it
 * stays; another member's reply is not found.
 */
export function withdrawOwnLateReply(
  database: Database,
  acting: Acting,
  input: LateReplyReference,
) {
  const parsed = lateReplyReferenceSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, reason: "invalidInput" as const };
  }
  return database.transaction((tx) => {
    const found = tx
      .select({
        id: lateReply.id,
        conversationId: lateReply.conversationId,
        state: lateReply.state,
        reopenId: lateReply.reopenId,
      })
      .from(lateReply)
      .where(and(eq(lateReply.id, parsed.data.lateReplyId), eq(lateReply.writtenBy, acting.userId)))
      .get();
    if (!found) {
      return { ok: false as const, reason: "notFound" as const };
    }
    if (found.state !== "waiting") {
      return { ok: false as const, reason: "notWaiting" as const };
    }
    if (isWindowOpen(lastIncomingAt(tx, found.conversationId), Date.now())) {
      return { ok: false as const, reason: "answered" as const };
    }
    dropUnneededReopen(tx, found, "replyWithdrawn");
    tx.update(lateReply).set({ state: "withdrawn" }).where(eq(lateReply.id, found.id)).run();
    // Its words stay out of the log, as every patient's conversation does.
    recordAudit(tx, acting.userId, {
      action: "update",
      entityType: "lateReply",
      entityId: found.id,
      patientId: null,
      before: { state: "waiting" },
      after: { state: "withdrawn" },
    });
    return { ok: true as const };
  });
}

/** Whether late reply `id` still waits: its writer may have withdrawn it while the alarm sent earlier ones. */
function stillWaiting(database: Writer, id: string) {
  const current = database
    .select({ state: lateReply.state })
    .from(lateReply)
    .where(eq(lateReply.id, id))
    .get();
  return current?.state === "waiting";
}

/**
 * Sends `waiting` as its writer wrote it. A limit on the number, or anything
 * else that keeps it from going now, leaves it waiting; Meta refusing it
 * makes it not delivered, for its writer to try again. A send that threw, or
 * whose answer could not be stored, is unconfirmed, not sent again: Meta may
 * have taken it, and its send takes no idempotency key. An eviction before
 * that is recorded leaves it waiting, so the next alarm sends it again.
 */
async function deliver(database: Database, cloud: WhatsappCloud, waiting: Waiting) {
  if (!stillWaiting(database, waiting.id)) {
    return;
  }
  // A contact changed since it was written: the number may no longer hear about each patient.
  const reachedNow = new Set(waiting.phone === null ? [] : reachedIds(database, waiting.phone));
  if (!waiting.patientIds.every((id) => reachedNow.has(id))) {
    notDelivered(database, waiting, "answered");
    return;
  }
  const message = {
    kind: "person" as const,
    conversationId: waiting.conversationId,
    text: waiting.text,
    sentBy: waiting.writtenBy,
    writtenAt: waiting.createdAt,
  };
  const sent = await send(database, cloud, message, (tx, stored) => {
    const answerer = { memberId: waiting.writtenBy, keepsRecords: waiting.keepsRecords };
    const reply = {
      answerer,
      conversationId: waiting.conversationId,
      since: waiting.createdAt,
      writtenAt: waiting.createdAt,
    };
    settleReply(tx, reply, stored);
    tx.update(lateReply)
      .set({ state: "delivered", whatsappMessageId: stored.id })
      .where(eq(lateReply.id, waiting.id))
      .run();
    dropUnneededReopen(tx, waiting, "answered");
  }).catch((error: unknown) => {
    log.error("late-reply", "sending a late reply threw", {
      lateReplyId: waiting.id,
      error: errorClass(error),
    });
    return null;
  });
  if (!sent || (!sent.ok && (sent.reason === "notReached" || sent.reason === "outcomeUnknown"))) {
    notDelivered(database, waiting, "answered", "unconfirmed");
  }
  if (sent && !sent.ok && sent.reason === "refused") {
    notDelivered(database, waiting, "answered");
  }
}

/**
 * Whether the patient wrote after `waiting`'s template was queued, yet the
 * window that opened closed before the reply could go (Meta held the number
 * all along, say): it needs the template again.
 */
function missedWindow(waiting: Waiting, lastIncoming: number | null) {
  return lastIncoming !== null && lastIncoming > waiting.reopenQueuedAt;
}

/**
 * Puts `waiting`, whose window closed unused, behind a reopen template queued
 * since; the one it leaves is dropped if it has not gone and no other reply
 * waits behind it.
 */
function reopenAgain(database: Database, waiting: Waiting) {
  database.transaction((tx) => {
    // Its writer may have withdrawn it while the alarm sent earlier ones.
    if (!stillWaiting(tx, waiting.id)) {
      return;
    }
    dropUnneededReopen(tx, waiting, "answered");
    const reopenId = reopenFor(tx, waiting.conversationId);
    tx.update(lateReply).set({ reopenId }).where(eq(lateReply.id, waiting.id)).run();
  });
}

/** The alarm's tries at settling a late reply that may throw before it stops waiting. */
const maxLateReplyAttempts = 5;

/**
 * Counts a try at settling `waiting` that threw; the last one makes it not
 * delivered (`notDelivered`), so a reply that throws each time stops waiting
 * and its writer is told.
 */
function countFailedAttempt(database: Database, waiting: Waiting) {
  database.transaction((tx) => {
    const counted = tx
      .update(lateReply)
      .set({ attempts: sql`${lateReply.attempts} + 1` })
      .where(and(eq(lateReply.id, waiting.id), eq(lateReply.state, "waiting")))
      .returning({ attempts: lateReply.attempts })
      .get();
    if (counted && counted.attempts >= maxLateReplyAttempts) {
      log.error("late-reply", "a late reply failed every attempt", { lateReplyId: waiting.id });
      notDelivered(tx, waiting, "replyNotDelivered");
    }
  });
}

/**
 * Settles every late reply that is due, oldest first: the object's alarm.
 * One the patient answered goes, or waits behind the template again when the
 * window that answer opened closed first; one whose template's chance ended
 * without an answer is not delivered. One that throws counts a failed
 * attempt (`countFailedAttempt`).
 */
async function settleLateReplies(database: Database, cloud: WhatsappCloud) {
  const failures: unknown[] = [];
  for (const one of waitingReplies(database)) {
    try {
      await settleLateReply(database, cloud, one);
    } catch (error) {
      failures.push(error);
      try {
        countFailedAttempt(database, one);
      } catch (countError) {
        log.error("late-reply", "counting a late reply's failed attempt threw", {
          lateReplyId: one.id,
          error: errorClass(countError),
        });
      }
    }
  }
  // One that throws keeps none after it from settling; the alarm then fails as it did.
  if (failures.length > 0) {
    throw failures[0];
  }
}

async function settleLateReply(database: Database, cloud: WhatsappCloud, one: Waiting) {
  const now = Date.now();
  const lastIncoming = lastIncomingAt(database, one.conversationId);
  if (isWindowOpen(lastIncoming, now)) {
    if (reach(database, cloud).ok) {
      await deliver(database, cloud, one);
    }
    return;
  }
  if (missedWindow(one, lastIncoming)) {
    reopenAgain(database, one);
    return;
  }
  const endsAt = chanceEndsAt(one);
  if (endsAt !== null && endsAt <= now) {
    notDelivered(database, one, "replyNotDelivered");
  }
}

/** The late replies waiting behind the reopen template, settled when the patient answers or its chance ends. */
export const lateRepliesJob: Job = {
  name: "late replies",
  nextDue: (database, { whatsapp }) => nextLateReplyAlarm(database, whatsapp),
  run: (database, { whatsapp }) => settleLateReplies(database, whatsapp),
};
