import { and, eq } from "drizzle-orm";

import { windowClosesAt } from "#/lib/conversation-window.ts";
import { countdownOf } from "#/lib/handoff-countdown.ts";
import type { Countdown } from "#/lib/handoff-countdown.ts";

import type { Database, Writer } from "#/organization/database.ts";
import { answerersOf } from "#/organization/conversation-access.ts";
import { notify } from "#/organization/notifications.ts";
import { member } from "#/organization/schema.ts";
import { handoff, handoffRecipient } from "#/organization/whatsapp-schema.ts";
import { lastIncomingAt } from "#/organization/whatsapp-messages.ts";
import type { Job } from "#/organization/jobs.ts";

// Sends a handoff's reminders when its countdown (`src/lib/handoff-countdown.ts`)
// says they are due.

/** The open handoffs that count down, each with its reminders still to go before the window closes. */
function countdowns(database: Writer, now: number): Countdown[] {
  const open = database
    .select({
      id: handoff.id,
      conversationId: handoff.conversationId,
      forPractitioner: handoff.forPractitioner,
      createdAt: handoff.createdAt,
      remindedFor: handoff.remindedFor,
      widelyRemindedFor: handoff.widelyRemindedFor,
    })
    .from(handoff)
    .where(and(eq(handoff.state, "open"), eq(handoff.countsDown, true)))
    .all();
  return open.flatMap((one) => {
    const closesAt = windowClosesAt(lastIncomingAt(database, one.conversationId));
    return closesAt !== null && closesAt > now ? [countdownOf(one, closesAt)] : [];
  });
}

/** When the object's alarm should next fire for a reminder, or `null` when none is to go. */
function nextReminderAlarm(database: Database): number | null {
  const due = countdowns(database, Date.now())
    .flatMap((one) => [one.recipientsAt, one.othersAt])
    .filter((at) => at !== null);
  return due.length > 0 ? Math.min(...due) : null;
}

/** The handoff's recipients who are still active members. */
function activeRecipients(database: Writer, handoffId: string) {
  return database
    .select({ memberId: handoffRecipient.memberId })
    .from(handoffRecipient)
    .innerJoin(member, eq(member.userId, handoffRecipient.memberId))
    .where(and(eq(handoffRecipient.handoffId, handoffId), eq(member.active, true)))
    .all()
    .map((row) => row.memberId);
}

function isDue(at: number | null, now: number) {
  return at !== null && at <= now;
}

/** Who a countdown's due reminders go to: its recipients, and every other member who may answer it. */
function remindedMembers(
  database: Database,
  countdown: Countdown,
  due: { recipients: boolean; others: boolean },
) {
  const recipients = activeRecipients(database, countdown.id);
  if (!due.others) {
    return recipients;
  }
  const others = answerersOf(database, countdown).filter((id) => !recipients.includes(id));
  return due.recipients || !countdown.othersOnly ? [...recipients, ...others] : others;
}

/** Notifies `members` of the countdown's reminder, and records which close it went for. */
function remind(tx: Writer, countdown: Countdown, members: string[], othersToo: boolean) {
  notify(tx, members, {
    kind: "handoffReminder",
    handoffId: countdown.id,
    until: countdown.closesAt,
  });
  const closesAt = countdown.closesAt;
  tx.update(handoff)
    .set(
      othersToo
        ? { remindedFor: closesAt, widelyRemindedFor: closesAt }
        : { remindedFor: closesAt },
    )
    .where(eq(handoff.id, countdown.id))
    .run();
}

/** Sends each handoff reminder that is due: the object's alarm. */
function sendDueReminders(database: Database) {
  const now = Date.now();
  for (const countdown of countdowns(database, now)) {
    const due = {
      recipients: isDue(countdown.recipientsAt, now),
      others: isDue(countdown.othersAt, now),
    };
    if (due.recipients || due.others) {
      const members = remindedMembers(database, countdown, due);
      database.transaction((tx) => remind(tx, countdown, members, due.others));
    }
  }
}

/** The reminders of a handoff before the patient's window closes. */
export const handoffRemindersJob: Job = {
  name: "handoff reminders",
  nextDue: (database) => nextReminderAlarm(database),
  run: (database) => sendDueReminders(database),
};
