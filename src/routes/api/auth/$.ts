import { createFileRoute } from "@tanstack/react-router";

import { handleAuthRequest } from "#/server/auth.ts";
import { currentAuthMode, workerEnv } from "#/server/with-organization.ts";

// Better Auth's sign-in and sign-out (`handleAuthRequest`), served only in its mode.
function serve(request: Request) {
  if (currentAuthMode() !== "betterAuth") {
    return new Response(null, { status: 404 });
  }
  return handleAuthRequest(request, workerEnv);
}

export const Route = createFileRoute("/api/auth/$")({
  server: {
    handlers: {
      // Every method, so `handleAuthRequest` answers all of them.
      ANY: ({ request }) => serve(request),
    },
  },
});
