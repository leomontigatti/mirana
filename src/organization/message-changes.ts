import { and, asc, eq, isNull, lt, sql } from "drizzle-orm";
import { z } from "zod";

import { whatsappUserId } from "#/lib/audit-fields.ts";
import type { MessageChange, WhatsappEvents } from "#/lib/whatsapp-messages.ts";
import { present } from "#/lib/present.ts";

import { recordAudit } from "#/organization/audit.ts";
import { inList } from "#/organization/database.ts";
import type { Database, Writer } from "#/organization/database.ts";
import { settleDeletedReply } from "#/organization/failed-replies.ts";
import { holdForThePhone } from "#/organization/phone-replies.ts";
import { messageChange } from "#/organization/webhook-schema.ts";
import { storeWhatsappEvents } from "#/organization/whatsapp-messages.ts";
import { whatsappMessage } from "#/organization/whatsapp-schema.ts";

// A message edited or deleted on WhatsApp (ADR-0020): the conversation shows
// the new words, or that it was deleted, and the words it had stay in the
// audit log only. An edit starts no turn: one before its turn is what the turn
// reads, one after changes nothing the turn did. A message deleted before its
// turn drops out of it. The business's edit or deletion, on the practice's
// phone, is a person writing: it holds the conversation for the phone again.
// One that comes before its message waits for it, and one Meta delivers again
// changes nothing.

/** How long a change is kept: Meta delivers for up to 7 days. */
const keptForMs = 7 * 24 * 60 * 60_000;

const jsonObject = z.record(z.string(), z.unknown());

/**
 * `payload` with its media's caption made `caption`, so the words it had stay
 * in the audit log only and the media still opens; as it was when it holds
 * no media object.
 */
function withCaption(payload: string, type: string, caption: string | null) {
  try {
    const message = jsonObject.safeParse(JSON.parse(payload));
    const media = message.success ? jsonObject.safeParse(message.data[type]) : null;
    if (!message.success || !media?.success) {
      return payload;
    }
    return JSON.stringify({ ...message.data, [type]: { ...media.data, caption } });
  } catch {
    return payload;
  }
}

/** Applies `change` to its stored message, unless it was deleted or shows a later edit. */
function applyChange(tx: Writer, change: MessageChange) {
  const message = present(
    tx
      .select({
        id: whatsappMessage.id,
        conversationId: whatsappMessage.conversationId,
        direction: whatsappMessage.direction,
        type: whatsappMessage.type,
        text: whatsappMessage.text,
        payload: whatsappMessage.payload,
        judgement: whatsappMessage.judgement,
        editedAt: whatsappMessage.editedAt,
        deletedAt: whatsappMessage.deletedAt,
      })
      .from(whatsappMessage)
      .where(eq(whatsappMessage.whatsappId, change.originalId))
      .get(),
    "A change is applied once its message is stored",
  );
  // A deleted message stays deleted; an edit Meta stamps before the one shown changes nothing.
  const { edited } = change;
  if (
    message.deletedAt !== null ||
    (edited && message.editedAt !== null && message.editedAt > change.at)
  ) {
    return;
  }
  // First: a reply deleted on the phone reopens what it answered under the hold it starts.
  if (change.byBusiness) {
    holdForThePhone(tx, message.conversationId, change.at);
  }
  const before = { type: message.type, text: message.text };
  const entry = { entityType: "whatsappMessage", entityId: message.id, patientId: null, before };
  if (edited) {
    const payload =
      edited.type === "text"
        ? edited.payload
        : withCaption(message.payload, edited.type, edited.text);
    tx.update(whatsappMessage)
      .set({ type: edited.type, text: edited.text, payload, editedAt: change.at })
      .where(eq(whatsappMessage.id, message.id))
      .run();
    const after = { type: edited.type, text: edited.text };
    recordAudit(tx, whatsappUserId, { ...entry, action: "update", after });
  } else {
    const waiting = message.direction === "incoming" && message.judgement === null;
    tx.update(whatsappMessage)
      .set({
        text: null,
        payload: "{}",
        deletedAt: change.at,
        ...(waiting && { judgement: "notForPractitioner" as const }),
      })
      .where(eq(whatsappMessage.id, message.id))
      .run();
    recordAudit(tx, whatsappUserId, { ...entry, action: "delete", after: null });
    settleDeletedReply(tx, message.id);
  }
}

/**
 * Applies every change not applied yet whose message is stored, in Meta's
 * order and, within one second, as they came; first drops the changes Meta
 * would no longer deliver again.
 */
function applyMessageChanges(tx: Writer) {
  tx.delete(messageChange)
    .where(lt(messageChange.createdAt, Date.now() - keptForMs))
    .run();
  const due = tx
    .select({ id: messageChange.id, change: messageChange.change })
    .from(messageChange)
    .where(
      and(
        isNull(messageChange.appliedAt),
        inList(
          messageChange.originalId,
          tx.select({ id: whatsappMessage.whatsappId }).from(whatsappMessage),
        ),
      ),
    )
    .orderBy(asc(sql`${messageChange}.rowid`))
    .all();
  due.sort((one, other) => one.change.at - other.change.at);
  for (const { id, change } of due) {
    applyChange(tx, change);
    tx.update(messageChange).set({ appliedAt: Date.now() }).where(eq(messageChange.id, id)).run();
  }
}

/**
 * Stores the messages edited or deleted on WhatsApp, each once, in one
 * transaction, and applies those whose message is stored: a change that comes
 * before its message waits for it, until `applyWaitingChanges`.
 */
export function storeMessageChanges(database: Database, changes: readonly MessageChange[]) {
  database.transaction((tx) => {
    for (const change of changes) {
      tx.insert(messageChange)
        .values({ whatsappId: change.whatsappId, originalId: change.originalId, change })
        .onConflictDoNothing()
        .run();
    }
    applyMessageChanges(tx);
  });
}

/** Applies the changes that waited for messages stored since. */
export function applyWaitingChanges(database: Database) {
  database.transaction((tx) => applyMessageChanges(tx));
}

/** Stores what Meta's webhook gave mirana directly, and applies the changes that waited for its messages. */
export function storeWebhookEvents(database: Database, events: WhatsappEvents) {
  const stored = storeWhatsappEvents(database, events);
  applyWaitingChanges(database);
  return stored;
}
