import { useRouter } from "@tanstack/react-router";
import { useState } from "react";

import { useRefresh } from "#/hooks/use-refresh.ts";
import { serverAnswer, shownPath } from "#/components/save-failure.ts";
import { toast } from "#/components/ui/toast.ts";
import { isListStale } from "#/lib/changed-meanwhile.ts";

/**
 * An action that is no form's submit, such as `Archivar`: a refusal, or a call that failed, is told in
 * a toast. `run` answers what the server said, or `null` when it did not go through.
 */
export function useToastAction<Reason extends string>(
  tag: string,
  refusals: Record<Reason, { text: string }>,
) {
  const router = useRouter();
  const refresh = useRefresh();
  const [isRunning, setRunning] = useState(false);
  async function run<Done extends { ok: true }>(
    call: () => Promise<Done | { ok: false; reason: Reason }>,
    then: (answer: Done) => void | Promise<void>,
  ) {
    setRunning(true);
    const answer = await serverAnswer(tag, shownPath(router), call);
    if (answer?.ok) {
      await then(answer);
    } else if (answer) {
      if (isListStale(answer.reason)) {
        // The list shows it as it is now, to open it again.
        await refresh();
      }
      toast.destructive(refusals[answer.reason].text);
    }
    setRunning(false);
    return answer?.ok === true;
  }
  return { isRunning, run };
}
