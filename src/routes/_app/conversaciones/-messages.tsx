import { useRouter } from "@tanstack/react-router";
import { useState } from "react";

import { serverAnswer, shownPath } from "#/components/save-failure.ts";
import { toast } from "#/components/ui/toast.ts";
import { useRefresh } from "#/hooks/use-refresh.ts";

/**
 * Runs one of the inbox's calls, then reloads the page; a refusal is a toast
 * with its line in `refusals`, since no form holds it. Says whether it went.
 */
export function useInboxAction<Refusal extends string>(refusals: Record<Refusal, string>) {
  const router = useRouter();
  const refresh = useRefresh();
  const [running, setRunning] = useState(false);

  async function run(
    tag: string,
    call: () => Promise<{ ok: true } | { ok: false; reason: Refusal }>,
  ) {
    setRunning(true);
    try {
      const result = await serverAnswer(tag, shownPath(router), call);
      if (result?.ok) {
        await refresh();
      } else if (result) {
        toast.destructive(refusals[result.reason]);
      }
      return result?.ok === true;
    } finally {
      setRunning(false);
    }
  }

  return { running, run };
}
