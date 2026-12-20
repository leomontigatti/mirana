import type { WhatsappChannel } from "@underthing/contract";

import { fakeChannel, fakesChannel } from "#/dev/fake-channel.ts";
import type { WorkerEnv } from "#/server/caller.ts";

// underthing's channel (ADR-0019), which the object calls for everything that
// touches Meta: the Worker's `CHANNEL` service binding (`cloudflare.config.ts`), or
// the fake one the browser suite and the dev server run with.

const unbound = () =>
  Promise.reject(
    new Error("The Worker has no CHANNEL binding to underthing's channel (cloudflare.config.ts)"),
  );

/** A channel every call to which fails, as an unreachable one does: what a Worker without the binding has. */
const noChannel: WhatsappChannel = {
  signupLaunch: unbound,
  finishSignup: unbound,
  connection: unbound,
  disconnect: unbound,
  sendTemplate: unbound,
  sendText: unbound,
  showTyping: unbound,
  openMedia: unbound,
  createTemplate: unbound,
  readTemplate: unbound,
  templateNames: unbound,
};

/** The channel the Worker reaches; the object's tests mock this module (`fake-channel.test-support.ts`). */
export function channelFor(env: WorkerEnv): WhatsappChannel {
  if (fakesChannel(env)) {
    return fakeChannel;
  }
  return env.CHANNEL ?? noChannel;
}
