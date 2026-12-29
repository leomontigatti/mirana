/**
 * What a form saves: `latest`, read again as it saves, with the fields the user changed since it
 * `opened`. A field they did not touch keeps what someone else saved meanwhile.
 */
export function withEdits<Values extends Record<string, unknown>>(
  opened: Values,
  written: Values,
  latest: Values,
): Values {
  const edits = Object.entries(written).filter(([name, value]) => value !== opened[name]);
  return { ...latest, ...Object.fromEntries(edits) };
}

/** The same for a list picked from: what was added and taken away, over `latest`. */
export function withPicks(
  opened: readonly string[],
  picked: readonly string[],
  latest: readonly string[],
) {
  const kept = latest.filter((item) => picked.includes(item) || !opened.includes(item));
  const added = picked.filter((item) => !opened.includes(item) && !latest.includes(item));
  return [...kept, ...added];
}
