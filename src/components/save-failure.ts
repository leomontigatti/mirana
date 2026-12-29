// A save whose server call threw (a dropped connection, a database error)
// instead of answering with a refusal.

import type { AnyRouter } from "@tanstack/react-router";
import { errorClass, log } from "#/lib/log.ts";

import { toast } from "#/components/ui/toast.ts";

export const failedText = "No pudimos completar la acción. Probá de nuevo.";

/**
 * The server's answer, or null when the call threw, which only a form that tells
 * the user itself asks for: anything else takes `serverAnswer`. The log
 * line carries the tag, the page's path (its ids name the record) and the
 * error's class only: the error's message can carry what was sent (a failed
 * query lists its parameters), and the query string a patient search, patient
 * data both.
 */
export async function answerOrNull<T>(
  tag: string,
  path: string,
  call: () => Promise<T>,
): Promise<T | null> {
  try {
    return await call();
  } catch (error) {
    log.error("save-failed", "a server call threw", { call: tag, path, error: errorClass(error) });
    return null;
  }
}

/** The same for an action with no form: a toast tells the user that it threw. */
export async function serverAnswer<T>(tag: string, path: string, call: () => Promise<T>) {
  const answer = await answerOrNull(tag, path, call);
  if (answer === null) {
    toast.destructive(failedText);
  }
  return answer;
}

/** The page on screen: while a navigation loads, the form left behind is still shown. */
export function shownPath(router: AnyRouter) {
  return (router.state.resolvedLocation ?? router.state.location).pathname;
}
