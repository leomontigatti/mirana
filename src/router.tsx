import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import type { RouterHistory } from "@tanstack/react-router";
import { setupRouterSsrQueryIntegration } from "@tanstack/react-router-ssr-query";

import { FailedPage } from "#/components/ui/page-notice.tsx";

import { routeTree } from "./routeTree.gen.ts";

/** The app's router; a test gives it the `history` of the page it opens. */
export function getRouter(history?: RouterHistory) {
  const queryClient = new QueryClient();

  const router = createRouter({
    routeTree,
    context: { queryClient },
    history,
    scrollRestoration: true,
    defaultErrorComponent: FailedPage,
    defaultPreload: "intent",
    defaultPreloadStaleTime: 0,
    // Back from a save waits for the fresh data: a saved form never shows the old row.
    defaultStaleReloadMode: "blocking",
  });

  setupRouterSsrQueryIntegration({ router, queryClient });

  return router;
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
