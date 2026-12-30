import { describe, expect, it } from "vite-plus/test";

import { fakeChannel, fakesChannel } from "#/dev/fake-channel.ts";

describe("the fake channel of the browser suite", () => {
  it("runs only when asked for and with no Better Auth secret, so never on a deployed Worker", () => {
    expect(fakesChannel({ WHATSAPP_FAKE_CHANNEL: "true" })).toBe(true);
    expect(fakesChannel({ WHATSAPP_FAKE_CHANNEL: "true", BETTER_AUTH_SECRET: "s" })).toBe(false);
    expect(fakesChannel({})).toBe(false);
  });

  it("accepts each message with an id of its own, and keeps a template waiting for review", async () => {
    const send = async () => {
      const sent = await fakeChannel.sendText("dev-organization", {
        to: { phone: "+5493514000001" },
        text: "Hola",
      });
      if (!sent.ok) {
        throw new Error(`the fake channel refused: ${sent.reason}`);
      }
      return sent.messageId;
    };
    // Two messages with one id would be stored as one: the id is unique per message.
    expect(await send()).not.toBe(await send());

    const created = await fakeChannel.createTemplate("dev-organization", {
      name: "recordatorio",
      languageCode: "es_AR",
      body: "Hola",
      examples: [],
      buttons: [],
    });
    expect(created).toMatchObject({ ok: true, status: "PENDING" });
  });

  it("serves the made-up media it names, and refuses any other", async () => {
    const image = await fakeChannel.openMedia("dev-organization", "media-fake-image-1", null);
    expect(image).toMatchObject({ ok: true, mimeType: "image/png" });

    const other = await fakeChannel.openMedia("dev-organization", "media-1", null);
    expect(other).toMatchObject({ ok: false, reason: "metaRefused" });
  });
});
