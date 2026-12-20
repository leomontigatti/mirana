import { and, desc, eq } from "drizzle-orm";

import type { AssistantModel } from "#/organization/assistant-model.ts";
import type { Database } from "#/organization/database.ts";
import { reach } from "#/organization/sending.ts";
import { typingRenewalWait } from "#/organization/typing-pause.ts";
import type { WhatsappCloud } from "#/organization/whatsapp-cloud.ts";
import { whatsappMessage } from "#/organization/whatsapp-schema.ts";
import { whatsappOn } from "#/organization/whatsapp-switch.ts";

// When the patient sees the assistant typing (docs/domain/assistant.md §
// Pace): from when their message queues a turn, renewed while the turn runs,
// and before each part of the reply. Only where the assistant will answer as
// far as mirana knows before the model reads the messages: no person holds
// the conversation and the number may send. Showing typing also marks the
// patient's latest message read, so a conversation a person holds gets neither.

/** Meta drops typing after 25 seconds: the turn renews it before then. */
const renewEveryMs = 20_000;

/** How long a delivery waits for the typing on the turns it queued. */
const queueTypingWaitMs = 2_000;

/** How many times a turn renews typing: two minutes, past any turn that ends. */
const mostRenewals = 6;

/** Per object, by conversation: the turn renewing typing now, and the typing still on its way to Meta. */
type TypingState = { renewals: Map<string, AbortController>; sending: Map<string, Promise<void>> };

const typingByObject = new WeakMap<Database, TypingState>();

function typingIn(database: Database) {
  let state = typingByObject.get(database);
  if (!state) {
    state = { renewals: new Map(), sending: new Map() };
    typingByObject.set(database, state);
  }
  return state;
}

/** Whether the assistant's typing may show in `conversationId` now. */
function mayType(database: Database, cloud: WhatsappCloud, conversationId: string) {
  return reach(database, cloud, { conversationId, whoeverHolds: false }).ok;
}

/** The patient's latest message in `conversationId`. */
function latestIncoming(database: Database, conversationId: string) {
  return database
    .select({ whatsappId: whatsappMessage.whatsappId, sentAt: whatsappMessage.sentAt })
    .from(whatsappMessage)
    .where(
      and(
        eq(whatsappMessage.conversationId, conversationId),
        eq(whatsappMessage.direction, "incoming"),
      ),
    )
    .orderBy(desc(whatsappMessage.sentAt))
    .get();
}

/**
 * Marks the patient's latest message read and shows them typing; a failure
 * only skips it. Kept until Meta answers, so the reply's typing goes after it.
 */
function showTyping(database: Database, cloud: WhatsappCloud, conversationId: string) {
  const latest = latestIncoming(database, conversationId);
  if (!latest) {
    return Promise.resolve();
  }
  const { sending } = typingIn(database);
  const shown = cloud.showTyping(latest.whatsappId).then(
    () => undefined,
    () => undefined,
  );
  const all = Promise.all([sending.get(conversationId), shown]).then(() => {
    if (sending.get(conversationId) === all) {
      sending.delete(conversationId);
    }
  });
  sending.set(conversationId, all);
  return shown;
}

/**
 * Shows typing in each conversation in `queued` whose turn the patient's
 * messages just queued, unless the deployment has WhatsApp off and so runs no
 * turn. Waits for Meta at most `queueTypingWaitMs`: Meta's
 * delivery is answered after it, and a slow typing goes on without holding it.
 */
export async function showTypingOnQueue(
  database: Database,
  services: { whatsapp: WhatsappCloud; assistant: AssistantModel },
  queued: readonly string[],
) {
  const { whatsapp, assistant } = services;
  if (!whatsappOn() || assistant.missingSetting()) {
    return;
  }
  const shown = Promise.all(
    queued.flatMap((conversationId) =>
      mayType(database, whatsapp, conversationId)
        ? [showTyping(database, whatsapp, conversationId)]
        : [],
    ),
  );
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, queueTypingWaitMs);
  });
  await Promise.race([shown, late]);
  clearTimeout(timer);
}

/**
 * Shows typing before a part of the assistant's reply, ending the renewal of
 * `conversationId`'s turn: typing after the reply's last part would promise
 * the patient another. Typing still on its way to Meta, from the queue or a
 * renewal, goes first, so none lands after the reply.
 */
export async function typeReplyPart(
  database: Database,
  cloud: WhatsappCloud,
  conversationId: string,
) {
  const { renewals, sending } = typingIn(database);
  renewals.get(conversationId)?.abort();
  await sending.get(conversationId);
  await showTyping(database, cloud, conversationId);
}

/**
 * Renews typing in `conversationId` while its turn runs, until the reply's
 * first part shows its own (`typeReplyPart`), the conversation may no longer
 * show it, or the returned function ends it.
 */
export function keepTyping(
  database: Database,
  cloud: WhatsappCloud,
  conversationId: string,
): () => void {
  const { renewals } = typingIn(database);
  renewals.get(conversationId)?.abort();
  const renewal = new AbortController();
  renewals.set(conversationId, renewal);
  void renew(database, cloud, conversationId, renewal.signal);
  return () => {
    renewal.abort();
    if (renewals.get(conversationId) === renewal) {
      renewals.delete(conversationId);
    }
  };
}

async function renew(
  database: Database,
  cloud: WhatsappCloud,
  conversationId: string,
  signal: AbortSignal,
) {
  // The typing shown when the patient's latest message queued the turn, by
  // Meta's clock: the first renewal comes before Meta drops it.
  let typedAt = latestIncoming(database, conversationId)?.sentAt ?? Date.now();
  for (let renewed = 0; renewed < mostRenewals; renewed++) {
    await typingRenewalWait(Math.max(0, typedAt + renewEveryMs - Date.now()), signal);
    if (signal.aborted || !mayType(database, cloud, conversationId)) {
      return;
    }
    await showTyping(database, cloud, conversationId);
    typedAt = Date.now();
  }
}
