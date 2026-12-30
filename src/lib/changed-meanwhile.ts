/**
 * Why a record `opened` from a list may not be saved over: someone else changed it, or it is gone from
 * `now`, the list read again. `null` when it is as it was, or as the form's own tries (`sent`) may have
 * left it, one that failed included: its answer may be all that was lost.
 */
export function changedMeanwhile<Listed extends { id: string }>(
  opened: Listed,
  now: readonly Listed[],
  sent: readonly Partial<Listed>[] = [],
) {
  const current = now.find(({ id }) => id === opened.id);
  if (!current) {
    return { ok: false, reason: "notFound" } as const;
  }
  const known = [opened, ...sent].flatMap((one) => Object.entries(one));
  const isKnown = Object.entries(current).every(([field, value]) =>
    known.some(([name, held]) => name === field && isSame(held, value)),
  );
  return isKnown ? null : ({ ok: false, reason: "changed" } as const);
}

const isSame = (one: unknown, other: unknown) => JSON.stringify(one) === JSON.stringify(other);

/** Whether a refusal says the list it was opened from is out of date, and is to be read again. */
export const isListStale = (reason: string) => reason === "changed" || reason === "notFound";
