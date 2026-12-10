import { asc, eq, lt } from "drizzle-orm";

import { whatsappUserId } from "#/lib/audit-fields.ts";
import type { MessageChange } from "#/lib/whatsapp-messages.ts";

import { recordAudit } from "#/organization/audit.ts";
import { inList } from "#/organization/database.ts";
import type { Database, Writer } from "#/organization/database.ts";
import { holdForThePhone } from "#/organization/phone-replies.ts";
import { pendingMessageChange } from "#/organization/webhook-schema.ts";
import { whatsappMessage } from "#/organization/whatsapp-schema.ts";

// A message edited or deleted on WhatsApp (ADR-0020): the conversation shows
// the new words, or that it was deleted, and the words it had stay in the
// audit log only. An edit starts no turn: one before its turn is what the turn
// reads, one after changes nothing the turn did. A message deleted before its
// turn drops out of it. The business's edit or deletion, on the practice's
// phone, is a person writing: it holds the conversation for the phone again.
// One that comes before its message waits for it.

/** How long a change waits for its message: Meta delivers for up to 7 days. */
const pendingForMs = 7 * 24 * 60 * 60_000;

function storeMessageChange(tx: Writer, change: MessageChange) {
  const message = tx
    .select({
      id: whatsappMessage.id,
      conversationId: whatsappMessage.conversationId,
      direction: whatsappMessage.direction,
      type: whatsappMessage.type,
      text: whatsappMessage.text,
      judgement: whatsappMessage.judgement,
      editedAt: whatsappMessage.editedAt,
      deletedAt: whatsappMessage.deletedAt,
    })
    .from(whatsappMessage)
    .where(eq(whatsappMessage.whatsappId, change.originalId))
    .get();
  if (!message) {
    tx.insert(pendingMessageChange).values({ originalId: change.originalId, change }).run();
    return;
  }
  // A deleted message stays deleted; an edit older than the one shown, delivered late, changes nothing.
  if (message.deletedAt !== null) {
    return;
  }
  const { edited } = change;
  const shownLater =
    message.editedAt !== null &&
    (message.editedAt > change.at ||
      (message.editedAt === change.at && message.text === edited?.text));
  if (edited && shownLater) {
    return;
  }
  const before = { type: message.type, text: message.text };
  const entry = { entityType: "whatsappMessage", entityId: message.id, patientId: null, before };
  if (edited) {
    // A caption's edit keeps the media's payload, which opens the photo.
    const payload = edited.type === "text" ? { payload: edited.payload } : {};
    tx.update(whatsappMessage)
      .set({ type: edited.type, text: edited.text, ...payload, editedAt: change.at })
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
  }
  if (change.byBusiness) {
    holdForThePhone(tx, message.conversationId, change.at);
  }
}

/** Applies the changes that waited for a message now stored, in Meta's order, and drops those that waited too long. */
function applyPending(tx: Writer) {
  const arrived = tx
    .select({ id: pendingMessageChange.id, change: pendingMessageChange.change })
    .from(pendingMessageChange)
    .where(
      inList(
        pendingMessageChange.originalId,
        tx.select({ id: whatsappMessage.whatsappId }).from(whatsappMessage),
      ),
    )
    .orderBy(asc(pendingMessageChange.createdAt))
    .all();
  arrived.sort((one, other) => one.change.at - other.change.at);
  if (arrived.length > 0) {
    tx.delete(pendingMessageChange)
      .where(
        inList(
          pendingMessageChange.id,
          arrived.map((one) => one.id),
        ),
      )
      .run();
  }
  for (const { change } of arrived) {
    storeMessageChange(tx, change);
  }
  tx.delete(pendingMessageChange)
    .where(lt(pendingMessageChange.createdAt, Date.now() - pendingForMs))
    .run();
}

/**
 * Stores the messages edited or deleted on WhatsApp, in one transaction,
 * after the delivery's messages: a change whose message is not stored yet
 * waits for it, and one that waited is applied once it is.
 */
export function storeMessageChanges(database: Database, changes: readonly MessageChange[]) {
  database.transaction((tx) => {
    for (const change of changes) {
      storeMessageChange(tx, change);
    }
    applyPending(tx);
  });
}
