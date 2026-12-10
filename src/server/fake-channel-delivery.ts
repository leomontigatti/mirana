import type { Delivery } from "@underthing/contract";

import { fakesChannel } from "#/dev/fake-channel.ts";
import { devOrganizationId } from "#/server/caller.ts";
import type { WorkerEnv } from "#/server/caller.ts";
import { deliverWhatsappEvents } from "#/server/channel-delivery.ts";

// The fake channel's side of a delivery, for the browser suite: a patient's
// message posted here reaches the dev organization as underthing's channel
// would deliver it (`channel-delivery.ts`). Served only where the fake channel
// runs (`src/dev/fake-channel.ts`), which no deployed Worker does.

export async function handleFakeChannelDelivery(request: Request, env: WorkerEnv) {
  if (!fakesChannel(env)) {
    return new Response("Not found", { status: 404 });
  }
  const delivery = await request.json<Delivery>().catch(() => null);
  if (delivery?.customerId !== devOrganizationId || !Array.isArray(delivery.events)) {
    return new Response("Not a delivery to the dev organization", { status: 400 });
  }
  const result = await deliverWhatsappEvents(env, delivery);
  return Response.json(result, { status: result.ok ? 200 : 500 });
}
