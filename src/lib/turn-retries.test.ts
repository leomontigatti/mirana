import * as fc from "fast-check";
import { describe, expect, it } from "vite-plus/test";

import { retryAt } from "#/lib/turn-retries.ts";

const minute = 60_000;
const hour = 60 * minute;

describe("when a failed turn runs again", () => {
  const closesAt = Date.parse("2099-01-05T15:00:00Z");
  const handOffAt = closesAt - 6 * hour;
  const now = fc.oneof(
    fc.integer({ min: closesAt - 30 * hour, max: closesAt + hour }),
    fc.integer({ min: -2, max: 2 }).map((offset) => handOffAt + offset),
  );
  const failedTurns = fc.integer({ min: 0, max: 40 });

  // Catches a retry set after the hand-off time, so the messages reach
  // reception late or never; one at or before now, which spins the alarm; and
  // a wait past the hour's cap.
  it("runs it within the hour, after now and no later than 6 hours before the window closes, until that time comes", async () => {
    await fc.assert(
      fc.property(failedTurns, now, (failed, at) => {
        const retry = retryAt(failed, at, closesAt);
        if (at >= handOffAt) {
          expect(retry).toBeNull();
          return;
        }
        expect(retry).not.toBeNull();
        expect(retry).toBeGreaterThan(at);
        expect(retry).toBeLessThanOrEqual(Math.min(at + hour, handOffAt));
      }),
      { numRuns: 1000 },
    );
  });

  // Catches a wait that shrinks or resets as failures pile up, and one that
  // grows by more than double or never reaches the hour.
  it("waits a minute first, then twice as long after each failure, up to an hour", () => {
    const farFromHandOff = closesAt - 24 * hour;
    const waits = Array.from({ length: 10 }, (_, failed) => {
      const retry = retryAt(failed, farFromHandOff, closesAt);
      return retry === null ? null : (retry - farFromHandOff) / minute;
    });

    expect(waits).toEqual([1, 2, 4, 8, 16, 32, 60, 60, 60, 60]);
  });

  // Catches a retry moved earlier than needed when the wait would pass the
  // hand-off time, which calls the model once more for nothing.
  it("runs it at the hand-off time when less than its wait remains", () => {
    expect(retryAt(0, handOffAt - 30_000, closesAt)).toBe(handOffAt);
    expect(retryAt(6, handOffAt - 10 * minute, closesAt)).toBe(handOffAt);
  });
});
