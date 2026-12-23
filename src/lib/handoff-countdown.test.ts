import { TZDate } from "@date-fns/tz";
import * as fc from "fast-check";
import { describe, expect, it } from "vite-plus/test";

import { practiceTimeZone } from "#/lib/dates.ts";
import { countdownOf } from "#/lib/handoff-countdown.ts";
import type { CountingHandoff } from "#/lib/handoff-countdown.ts";

const minute = 60_000;
const hour = 60 * minute;

const duringReminderHours = (at: number) => {
  const local = new TZDate(at, practiceTimeZone).getHours();
  return local >= 8 && local < 21;
};

/** The first minute at or after `planned` in reminder hours and before `closesAt`, minute by minute. */
function firstReminderMinute(planned: number, closesAt: number) {
  for (let at = planned; at < closesAt; at += minute) {
    if (duringReminderHours(at)) {
      return at;
    }
  }
  return null;
}

describe("a handoff's countdown", () => {
  // Minutes from 2099-01-05: closes move later by up to three days after
  // the handoff opened, as each later message from the patient moves them.
  const start = Date.parse("2099-01-05T00:00:00Z");
  const countingCase = fc
    .record({
      openedAt: fc.integer({ min: 0, max: 7 * 24 * 60 }),
      closesAfter: fc.oneof(
        fc.integer({ min: 1, max: 72 * 60 }),
        fc.constantFrom(4 * 60 - 1, 4 * 60, 4 * 60 + 1, 20 * 60 - 1, 20 * 60, 20 * 60 + 1),
      ),
      remindedFor: fc.constantFrom("never", "earlierClose", "thisClose"),
      widelyRemindedFor: fc.constantFrom("never", "earlierClose", "thisClose"),
    })
    .map(({ openedAt, closesAfter, remindedFor, widelyRemindedFor }) => {
      const createdAt = start + openedAt * minute;
      const closesAt = createdAt + closesAfter * minute;
      const sentFor = (when: string) =>
        when === "never" ? null : when === "thisClose" ? closesAt : closesAt - hour;
      const one: CountingHandoff = {
        id: "handoff",
        conversationId: "conversation",
        forPractitioner: false,
        createdAt,
        remindedFor: sentFor(remindedFor),
        widelyRemindedFor: sentFor(widelyRemindedFor),
      };
      return { one, closesAt };
    });

  // Catches a reminder planned at the wrong hour, held past 08:00 or not held
  // at night, sent after the close, sent twice for one close, skipped though
  // it went only for an earlier close, or dropped while it still has time to go.
  it("reminds recipients at the first reminder minute from 20 hours before the close, once per close, unless it fell before the handoff opened", async () => {
    await fc.assert(
      fc.property(countingCase, ({ one, closesAt }) => {
        const planned = closesAt - 20 * hour;
        const goes =
          (one.remindedFor === null || one.remindedFor < closesAt) && planned > one.createdAt;
        expect(countdownOf(one, closesAt).recipientsAt).toBe(
          goes ? firstReminderMinute(planned, closesAt) : null,
        );
      }),
      { numRuns: 1000 },
    );
  });

  // The same faults for the others' reminder, and one dropped, not sent at
  // once, when its time fell before the handoff opened.
  it("reminds the others at the first reminder minute from 4 hours before the close, or from the opening when that is later, once per close", async () => {
    await fc.assert(
      fc.property(countingCase, ({ one, closesAt }) => {
        const planned = Math.max(closesAt - 4 * hour, one.createdAt);
        const goes = one.widelyRemindedFor === null || one.widelyRemindedFor < closesAt;
        expect(countdownOf(one, closesAt).othersAt).toBe(
          goes ? firstReminderMinute(planned, closesAt) : null,
        );
      }),
      { numRuns: 1000 },
    );
  });

  // Catches recipients told again by the others' reminder after the opening
  // that just told them (at the 4-hour mark exactly too), and the others
  // reminded before the recipients are.
  it("reminds only the others exactly when their reminder fell at or before the opening, and never the others first", async () => {
    await fc.assert(
      fc.property(countingCase, ({ one, closesAt }) => {
        const countdown = countdownOf(one, closesAt);
        expect(countdown.othersOnly).toBe(closesAt - 4 * hour <= one.createdAt);
        if (countdown.othersOnly) {
          expect(countdown.recipientsAt).toBeNull();
        }
        if (countdown.recipientsAt !== null && countdown.othersAt !== null) {
          expect(countdown.recipientsAt).toBeLessThanOrEqual(countdown.othersAt);
        }
      }),
      { numRuns: 1000 },
    );
  });
});
