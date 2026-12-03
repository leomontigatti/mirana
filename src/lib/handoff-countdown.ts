import { practiceTimeZone, withinHours } from "#/lib/dates.ts";

// A handoff's countdown (docs/domain/assistant.md § Handoff): one opened
// inside the window counts back from its close, which each later message
// from the patient moves. Its recipients are reminded 20 hours before the
// close, and 4 hours before it every other member who may answer it is too,
// for one to the practitioner only practitioners who keep clinical records. Each
// reminder goes once per close, by the object's alarm, and none after the
// close. Nobody sets these times. A reminder that
// falls between 21:00 and 08:00 in the practice's zone, hours fixed for
// now, waits for 08:00, and does not go when the window closes first.

const hourMs = 60 * 60_000;
const reminderHours = { opens: 8, closes: 21 };

/** How many hours before the close each reminder goes. */
const hoursBefore = { recipients: 20, others: 4 };

export interface Countdown {
  id: string;
  conversationId: string;
  forPractitioner: boolean;
  closesAt: number;
  /** When its recipients' reminder goes; `null` when it went for this close, or fell before the handoff opened. */
  recipientsAt: number | null;
  /** When every other member's reminder goes; `null` when it went for this close. */
  othersAt: number | null;
  /** Whether the others' reminder fell before the handoff opened, whose recipients were just told. */
  othersOnly: boolean;
}

export interface CountingHandoff {
  id: string;
  conversationId: string;
  forPractitioner: boolean;
  createdAt: number;
  remindedFor: number | null;
  widelyRemindedFor: number | null;
}

/** Whether a reminder went for the window closing at `closesAt`: an earlier close's does not count. */
function wentFor(remindedFor: number | null, closesAt: number) {
  return remindedFor !== null && remindedFor >= closesAt;
}

/** When a reminder planned at `at` goes, held to 08:00–21:00; `null` when that is not before the close. */
function duringReminderHours(at: number, closesAt: number) {
  const held = withinHours(at, practiceTimeZone, reminderHours);
  return held < closesAt ? held : null;
}

/** The reminders of `one` still to go before its window closes at `closesAt`. */
export function countdownOf(one: CountingHandoff, closesAt: number): Countdown {
  const recipientsAt = closesAt - hoursBefore.recipients * hourMs;
  const othersAt = closesAt - hoursBefore.others * hourMs;
  const recipientsDone = wentFor(one.remindedFor, closesAt) || recipientsAt <= one.createdAt;
  const othersDone = wentFor(one.widelyRemindedFor, closesAt);
  return {
    id: one.id,
    conversationId: one.conversationId,
    forPractitioner: one.forPractitioner,
    closesAt,
    recipientsAt: recipientsDone ? null : duringReminderHours(recipientsAt, closesAt),
    othersAt: othersDone ? null : duringReminderHours(Math.max(othersAt, one.createdAt), closesAt),
    othersOnly: othersAt <= one.createdAt,
  };
}
