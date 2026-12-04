import { createFileRoute } from "@tanstack/react-router";

import { serveLiveSocket } from "#/server/live-socket.ts";
import { currentAuthMode, currentSessions, workerEnv } from "#/server/with-organization.ts";

export const Route = createFileRoute("/api/live")({
  server: {
    handlers: {
      GET: ({ request }) =>
        serveLiveSocket(request, workerEnv, currentAuthMode(), currentSessions()),
    },
  },
});
