import { eq } from "drizzle-orm";

import { whatsappUserId } from "#/lib/audit-fields.ts";
import type { MessageChange } from "#/lib/whatsapp-messages.ts";

import { recordAudit } from "#/organization/audit.ts";
import type { Database, Writer } from "#/organization/database.ts";
import { holdForThePhone } from "#/organization/phone-replies.ts";
import { whatsappMessage } from "#/organization/whatsapp-schema.ts";

// A message edited or deleted on WhatsApp (ADR-0020): the conversation shows
// the new words, or that it was deleted, and the words it had stay in the
// audit log only. An edit starts no turn: one before its turn is what the turn
// reads, one after changes nothing the turn did. A message deleted before its
// turn drops out of it. The business's edit or deletion, on the practice's
// phone, is a person writing: it holds the conversation for the phone again.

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
  // A deleted message stays deleted; an edit older than the one shown, delivered late, changes nothing.
  if (!message || message.deletedAt !== null) {
    return;
  }
  const { edited } = change;
  if (edited && message.editedAt !== null && message.editedAt >= change.at) {
    return;
  }
  const before = { type: message.type, text: message.text };
  const entry = { entityType: "whatsappMessage", entityId: message.id, patientId: null, before };
  if (edited) {
    tx.update(whatsappMessage)
      .set({ ...edited, editedAt: change.at })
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

/** Stores the messages edited or deleted on WhatsApp, in one transaction. */
export function storeMessageChanges(database: Database, changes: readonly MessageChange[]) {
  if (changes.length === 0) {
    return;
  }
  database.transaction((tx) => {
    for (const change of changes) {
      storeMessageChange(tx, change);
    }
  });
}
