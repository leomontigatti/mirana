/**
 * Why a record `opened` from a list may not be saved over: someone else changed it, or it is gone from
 * `now`, the list read again. `null` when it is as it was.
 */
export function changedMeanwhile<Listed extends { id: string }>(
  opened: Listed,
  now: readonly Listed[],
) {
  const current = now.find(({ id }) => id === opened.id);
  if (!current) {
    return { ok: false, reason: "notFound" } as const;
  }
  return JSON.stringify(current) === JSON.stringify(opened)
    ? null
    : ({ ok: false, reason: "changed" } as const);
}
