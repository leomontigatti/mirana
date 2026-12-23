import * as fc from "fast-check";
import { describe, expect, it } from "vite-plus/test";

import { confirmPayload, readButtonPayload, reopenPayload } from "#/lib/button-payloads.ts";

const appointmentId = "0b7d6f43-3c64-4f0e-9a51-7a2f1d3c9e10";

describe("a quick-reply button's payload", () => {
  it("reads back the appointment and start a confirm button was sent for, and the reopen button", () => {
    expect(readButtonPayload(confirmPayload(appointmentId, 4071240000000))).toEqual({
      kind: "confirm",
      appointmentId,
      startsAt: 4071240000000,
    });
    expect(readButtonPayload(reopenPayload())).toEqual({ kind: "reopen" });
  });

  it("reads anything else as no payload of mirana's", () => {
    for (const payload of [
      "",
      "confirm",
      `confirm:${appointmentId}`,
      `confirm:not-an-id:4071240000000`,
      `confirm:${appointmentId}:soon`,
      `confirm:${appointmentId}:4071240000000:extra`,
      "reopen:something",
      "cancel:whatever",
    ]) {
      expect(readButtonPayload(payload), payload).toBeNull();
    }
  });
});

describe("any template button's payload", () => {
  // Catches an id or a start cut where the payload splits, and a start read
  // back as text or rounded.
  it("reads back the appointment and start of any confirm button", async () => {
    await fc.assert(
      fc.property(
        fc.uuid(),
        fc.integer({ min: 0, max: Number.MAX_SAFE_INTEGER }),
        (id, startsAt) => {
          expect(readButtonPayload(confirmPayload(id, startsAt))).toEqual({
            kind: "confirm",
            appointmentId: id,
            startsAt,
          });
        },
      ),
    );
  });

  const uuidConfirm =
    /^confirm:[\da-f]{8}-[\da-f]{4}-[1-8][\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}:\d+$/;

  // Catches a reader that throws on a tap mirana did not send, which
  // would fail the whole webhook instead of passing the tap to the assistant,
  // and one that takes any text as the appointment's id.
  it("reads any other text as no payload, without throwing", async () => {
    const payload = fc.oneof(
      fc.string(),
      fc.string().map((rest) => `confirm:${rest}`),
      fc.tuple(fc.uuid(), fc.string()).map(([id, rest]) => `confirm:${id}:${rest}`),
      fc.tuple(fc.string(), fc.nat()).map(([id, startsAt]) => `confirm:${id}:${startsAt}`),
    );
    await fc.assert(
      fc.property(payload, (text) => {
        fc.pre(text !== reopenPayload() && !uuidConfirm.test(text));
        expect(readButtonPayload(text)).toBeNull();
      }),
      { numRuns: 1000 },
    );
  });
});
