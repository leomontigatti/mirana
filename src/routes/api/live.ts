import { createFileRoute } from "@tanstack/react-router";

import { betterAuthSession } from "#/server/auth.ts";
import { serveLiveSocket } from "#/server/live-socket.ts";
import { currentAuthMode, workerEnv } from "#/server/with-organization.ts";

// The session is read without forwarding a renewed cookie: Start would rebuild
// the 101 response to carry it, and the rebuilt response loses its socket. The
// next server function call renews the cookie instead.
export const Route = createFileRoute("/api/live")({
  server: {
    handlers: {
      GET: ({ request }) =>
        serveLiveSocket(request, workerEnv, currentAuthMode(), betterAuthSession(workerEnv)),
    },
  },
});
