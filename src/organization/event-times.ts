import { eq } from "drizzle-orm";

import type { WhatsappNumberEvent } from "#/lib/whatsapp-messages.ts";

import type { Writer } from "#/organization/database.ts";
import { eventTime } from "#/organization/webhook-schema.ts";

// Meta repeats a whole webhook call when one customer of it fails, so an older
// event about a template or the number can arrive after a newer one
// (underthing's contract 1.1, `EventTime`). Each thing such an event updates
// keeps the newest Meta time applied to it: an event strictly older is
// dropped, and a tie is applied, in the order the events arrive, since Meta's
// time is whole seconds.

/**
 * What a number event updates: the restrictions (business-started messaging
 * and those of other kinds) together, the account's being disabled, or the
 * messaging limit.
 */
export function numberThing(event: WhatsappNumberEvent) {
  switch (event.kind) {
    case "restricted":
    case "unrestricted":
    case "otherRestrictions":
      return "restrictions";
    case "disabled":
    case "reinstated":
      return "disabled";
    case "messagingLimit":
      return "messagingLimit";
  }
}

/** The newest Meta time applied to `thing`, or `0` when none was. */
export function newestApplied(tx: Writer, thing: string) {
  return (
    tx.select({ at: eventTime.at }).from(eventTime).where(eq(eventTime.thing, thing)).get()?.at ?? 0
  );
}

/** Whether an event about `thing` that Meta says happened `at` came after one newer was applied. */
export function olderThanApplied(tx: Writer, thing: string, at: number | undefined) {
  return at !== undefined && at < newestApplied(tx, thing);
}

/** Records that an event about `thing` from `at` was applied. */
export function recordApplied(tx: Writer, thing: string, at: number | undefined) {
  if (at === undefined) {
    return;
  }
  tx.insert(eventTime)
    .values({ thing, at })
    .onConflictDoUpdate({ target: eventTime.thing, set: { at } })
    .run();
}

/**
 * Whether an event about `thing` that Meta says happened `at` is to be
 * applied, recording `at` when it is: not when one newer was. One without
 * Meta's time, from Meta's own webhook path, is applied as it arrives.
 */
export function recordIfNotOlder(tx: Writer, thing: string, at: number | undefined) {
  if (olderThanApplied(tx, thing, at)) {
    return false;
  }
  recordApplied(tx, thing, at);
  return true;
}
