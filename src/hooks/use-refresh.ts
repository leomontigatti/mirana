import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";

import { invalidateLiveQueries } from "#/lib/live-updates.ts";

/**
 * Reads again what a save changed: the route's loaders, which it waits for, and every live query, which it does not.
 * The only way a screen invalidates the router (`vite.config.ts` rejects a
 * bare `router.invalidate()`), so no screen has to remember the live queries.
 */
export function useRefresh() {
  const router = useRouter();
  const queryClient = useQueryClient();
  return async () => {
    void invalidateLiveQueries(queryClient);
    await router.invalidate();
  };
}
