type Good<Answer> = Extract<Answer, { ok: true }>;

const isGood = <Answer extends { ok: boolean }>(answer: Answer): answer is Good<Answer> =>
  answer.ok;

/**
 * What a page's loader read. The frame has already seen to who is signed in, so a refusal here is a
 * failure: thrown, the page says that it could not load.
 */
export function loaded<Answer extends { ok: boolean; reason?: string }>(
  answer: Answer,
): Good<Answer> {
  if (!isGood(answer)) {
    throw new Error(`the page's data was refused: ${answer.reason}`);
  }
  return answer;
}

/** The same for one record's page: `null` when it is not there, which the page says itself. */
export function loadedOrMissing<Answer extends { ok: boolean; reason?: string }>(answer: Answer) {
  return !answer.ok && answer.reason === "notFound" ? null : loaded(answer);
}
