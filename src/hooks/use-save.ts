import { useRouter } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";

import { answerOrNull, failedText, shownPath } from "#/components/save-failure.ts";

/** What a form's problem is about: one of its fields, by its name, or `form`. */
export type Problems = ReadonlyMap<PropertyKey, string>;

/** What a form says to each of the server's refusals, and under which field: with none, over them all. */
type Refusals<Reason extends string> = Record<Reason, { field?: string; text: string }>;

const succeeded = <Answer extends { ok: boolean }>(
  answer: Answer,
): answer is Answer & { ok: true } => answer.ok;

/**
 * A form's submit: `save` makes the call, and `done` follows while the form still says it is saving.
 * A refusal, or a call that failed, is a problem of the form, which keeps what it holds. `isHere` says
 * whether the page it was sent from is still open: only then may `done` go on to another. `tell` words
 * a refusal by what came with it, such as what a schedule collides with.
 */
export function useSave<Reason extends string>(
  tag: string,
  refusals: Refusals<Reason>,
  tell?: (answer: { ok: false; reason: Reason }) => string | null,
) {
  const router = useRouter();
  const [problems, setProblems] = useState<Problems>(new Map());
  const [isSaving, setSaving] = useState(false);
  const isOpen = useRef(false);
  useEffect(() => {
    isOpen.current = true;
    return () => {
      isOpen.current = false;
    };
  }, []);

  async function save<Answer extends { ok: true } | { ok: false; reason: Reason }>(
    call: () => Promise<Answer>,
    done: (answer: Answer & { ok: true }, isHere: () => boolean) => void | Promise<void>,
  ) {
    const { pathname } = router.state.location;
    const isHere = () => isOpen.current && router.state.location.pathname === pathname;
    setSaving(true);
    setProblems(new Map());
    const answer = await answerOrNull(tag, shownPath(router), call);
    if (answer && succeeded(answer)) {
      await done(answer, isHere);
    } else if (answer && !answer.ok) {
      const { field = "form", text } = refusals[answer.reason];
      setProblems(new Map([[field, tell?.(answer) ?? text]]));
    } else {
      setProblems(new Map([["form", failedText]]));
    }
    setSaving(false);
  }

  return { problems, setProblems, isSaving, save };
}
