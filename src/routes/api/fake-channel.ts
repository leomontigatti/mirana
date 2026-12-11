import { createFileRoute } from "@tanstack/react-router";

import { handleFakeChannelDelivery } from "#/server/fake-channel-delivery.ts";
import { workerEnv } from "#/server/with-organization.ts";

export const Route = createFileRoute("/api/fake-channel")({
  server: {
    handlers: {
      POST: ({ request }) => handleFakeChannelDelivery(request, workerEnv),
    },
  },
});
