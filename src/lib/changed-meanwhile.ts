/**
 * Why a record `opened` from a list may not be saved over: someone else changed it, or it is gone from
 * `now`, the list read again. `null` when it is as it was, or whole as one of `orAs`, how the form's own
 * tries may have left it.
 */
export function changedMeanwhile<Listed extends { id: string }>(
  opened: Listed,
  now: readonly Listed[],
  orAs: readonly Listed[] = [],
) {
  const current = now.find(({ id }) => id === opened.id);
  if (!current) {
    return { ok: false, reason: "notFound" } as const;
  }
  const asNow = JSON.stringify(current);
  return [opened, ...orAs].some((known) => JSON.stringify(known) === asNow)
    ? null
    : ({ ok: false, reason: "changed" } as const);
}

/** Whether a refusal says the list it was opened from is out of date, and is to be read again. */
export const isListStale = (reason: string) => reason === "changed" || reason === "notFound";
