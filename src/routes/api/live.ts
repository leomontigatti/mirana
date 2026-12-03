import { createFileRoute } from "@tanstack/react-router";

import { clerkSession } from "#/server/caller.ts";
import { serveLiveSocket } from "#/server/live-socket.ts";
import { currentAuthMode, workerEnv } from "#/server/with-organization.ts";

export const Route = createFileRoute("/api/live")({
  server: {
    handlers: {
      GET: ({ request }) =>
        serveLiveSocket(request, workerEnv, currentAuthMode(), clerkSession(workerEnv)),
    },
  },
});
