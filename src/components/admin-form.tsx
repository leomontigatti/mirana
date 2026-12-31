import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";

import { serverAnswer, shownPath } from "#/components/save-failure.ts";
import { useRefresh } from "#/hooks/use-refresh.ts";
import { invalidateLiveQueries } from "#/lib/live-updates.ts";
import { Alert, AlertDescription, AlertTitle } from "#/components/shadcn/alert.tsx";

// The submit step every form and button on the old kit goes through, and its error copy.

/**
 * Runs a server function, shows its refusal as the copy `messages` gives it,
 * and reloads the route's data when it succeeds, pending until that is done.
 * `run` resolves to whether it succeeded; so does `save`, which reloads nothing.
 */
export function useFormAction<R extends string>(
  messages: Record<R, string>,
  /** The refusals about one field, by the form's name for it. */
  refusalFields: Partial<Record<R, string>> = {},
) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const refresh = useRefresh();
  const [error, setError] = useState<string | null>(null);
  const [errorField, setErrorField] = useState("");
  const [pending, setPending] = useState(false);

  type Action = () => Promise<{ ok: true } | { ok: false; reason: R }>;

  /** What `run` and `save` share: whether it succeeded, with its refusal shown if not. */
  async function attempt(action: Action, after: () => Promise<void>): Promise<boolean> {
    setPending(true);
    setError(null);
    try {
      const result = await serverAnswer("form-action", shownPath(router), action);
      if (!result) {
        return false;
      }
      if (!result.ok) {
        setError(messages[result.reason]);
        setErrorField(refusalFields[result.reason] ?? "");
        return false;
      }
      await after();
      return true;
    } finally {
      setPending(false);
    }
  }

  return {
    error,
    errorField,
    setError,
    pending,
    run: (action: Action) => attempt(action, refresh),
    /**
     * For a form page, which leaves once saved. Going back reloads what it goes
     * back to; reloading here would reload the form too, and what was saved can
     * take the form away (a schedule ended yesterday can no longer be changed).
     */
    save: (action: Action) =>
      attempt(action, async () => {
        void invalidateLiveQueries(queryClient);
      }),
  };
}

export function ErrorAlert({ message }: { message: string | null }) {
  if (!message) {
    return null;
  }
  return (
    <Alert variant="destructive">
      <AlertTitle>Hay un problema</AlertTitle>
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  );
}

/** A screen's whole content when its loader was refused. */
export function RefusalMessage({ message }: { message: string }) {
  return (
    <div className="mx-auto max-w-3xl">
      <ErrorAlert message={message} />
    </div>
  );
}
