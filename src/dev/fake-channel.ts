import type { MetaRefusal, SendResult, WhatsappChannel } from "@underthing/contract";

import { fakeMedia } from "#/dev/fake-channel-media.ts";

// underthing's channel answered inside the Worker, for the browser suite and
// the dev server, which run with no channel and no Meta account
// (`playwright.config.ts`): signup connects a made-up number, a message sent
// is accepted with an id of its own, made-up media is served for the ids
// `fake-channel-media.ts` names, and a template sent for review waits for a
// verdict that never comes. Nothing leaves the Worker.

/** Whether the Worker answers the channel's calls itself: only with `WHATSAPP_FAKE_CHANNEL` and no Better Auth secret, which every deployed Worker has. */
export function fakesChannel(env: { WHATSAPP_FAKE_CHANNEL?: string; BETTER_AUTH_SECRET?: string }) {
  return env.WHATSAPP_FAKE_CHANNEL === "true" && !env.BETTER_AUTH_SECRET;
}

/** The made-up number the fake signup connects, whatever the popup said. */
export const fakeChannelNumber = {
  phoneNumberId: "100000000000001",
  businessAccountId: "100000000000002",
  displayNumber: "+54 9 351 555-0100",
};

const noVerdict: MetaRefusal = {
  ok: false,
  reason: "metaRefused",
  metaError: { code: 100, message: "The fake channel gives no verdict on a template" },
};

function accepted(to: { phone: string } | { userId: string }): Promise<SendResult> {
  return Promise.resolve({
    ok: true,
    messageId: `wamid.fake-${crypto.randomUUID()}`,
    recipient:
      "phone" in to
        ? { phone: to.phone, userId: null, username: null }
        : { phone: null, userId: to.userId, username: null },
  });
}

export const fakeChannel: WhatsappChannel = {
  signupLaunch: () =>
    Promise.resolve({ appId: "fake-channel-app", configurationId: "fake-channel-signup" }),
  finishSignup: (_customerId, finish) =>
    Promise.resolve({
      ok: true,
      connection: {
        mode: finish.mode,
        ...fakeChannelNumber,
        messagingLimit: "TIER_250",
        state: "connected",
        failureReason: null,
        connectedAt: Date.now(),
      },
    }),
  connection: () => Promise.resolve(null),
  disconnect: () => Promise.resolve({ ok: true }),
  sendTemplate: (_customerId, { to }) => accepted(to),
  sendText: (_customerId, { to }) => accepted(to),
  showTyping: () => Promise.resolve({ ok: true }),
  async openMedia(_customerId, mediaId) {
    const media = await fakeMedia(mediaId);
    if (!media) {
      return {
        ok: false,
        reason: "metaRefused",
        metaError: { code: 100, message: "Unsupported get request." },
      };
    }
    return {
      ok: true,
      mimeType: media.mimeType,
      // oxlint-disable-next-line typescript/no-unsafe-assignment -- Workers types a response's body as `ReadableStream<any>`; its chunks are bytes.
      body: new Response(media.bytes).body ?? new ReadableStream({ type: "bytes" }),
      partial: false,
      length: String(media.bytes.byteLength),
      acceptRanges: null,
      contentRange: null,
    };
  },
  createTemplate: () =>
    Promise.resolve({
      ok: true,
      templateId: `fake-template-${crypto.randomUUID()}`,
      status: "PENDING",
    }),
  readTemplate: () => Promise.resolve(noVerdict),
  templateNames: () => Promise.resolve({ ok: true, names: [] }),
};
