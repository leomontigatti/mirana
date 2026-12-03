// When a turn the model could not read runs again (docs/domain/assistant.md
// § The conversation window): each time a little later, until the hand-off
// time, when its messages go to reception instead.

const minuteMs = 60_000;

/** The first retry's wait, doubled after each failure up to `longestRetryMs`. */
const firstRetryMs = minuteMs;

const longestRetryMs = 60 * minuteMs;

/** How long before the window closes an unread message is handed off (#151's default). */
const handOffBeforeCloseMs = 6 * 60 * minuteMs;

/**
 * When a turn that failed after `failedTurns` earlier failures runs again,
 * for a window closing at `closesAt`: never past the hand-off time, and
 * `null` once that time has come.
 */
export function retryAt(failedTurns: number, now: number, closesAt: number): number | null {
  const handOffAt = closesAt - handOffBeforeCloseMs;
  if (now >= handOffAt) {
    return null;
  }
  const wait = Math.min(firstRetryMs * 2 ** failedTurns, longestRetryMs);
  return Math.min(now + wait, handOffAt);
}
