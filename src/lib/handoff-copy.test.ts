import { describe, expect, it } from "vite-plus/test";

import { handoffReasonLabel } from "#/lib/handoff-copy.ts";
import type { HandoffReason } from "#/lib/handoffs.ts";
import type { MediaType } from "#/lib/whatsapp-messages.ts";

/** The label of a handoff that holds or never held a reply. */
function label(reason: HandoffReason, media: MediaType[] = []) {
  return handoffReasonLabel({ reason, media, heldReplyDropped: false });
}

describe("a handoff's reason", () => {
  it("names only what the patient sent", () => {
    expect(label("media", ["image"])).toBe("Mandó una foto");
    expect(label("media", ["video"])).toBe("Mandó un video");
    expect(label("media", ["document"])).toBe("Mandó un archivo");
  });

  it("names each kind once when the patient sent several", () => {
    expect(label("media", ["image", "document", "image"])).toBe("Mandó una foto y un archivo");
    expect(label("media", ["image", "video", "document"])).toBe(
      "Mandó una foto, un video y un archivo",
    );
  });

  it("says a held reply was dropped, for either check that held it", () => {
    expect(handoffReasonLabel({ reason: "heldReply", media: [], heldReplyDropped: true })).toBe(
      "Respuesta retenida descartada",
    );
    expect(handoffReasonLabel({ reason: "leakedReply", media: [], heldReplyDropped: true })).toBe(
      "Respuesta retenida descartada",
    );
    expect(handoffReasonLabel({ reason: "leakedReply", media: [], heldReplyDropped: false })).toBe(
      "Respuesta retenida para revisar",
    );
  });

  it("names the media only on a handoff for them", () => {
    expect(label("patientAsked", ["image"])).toBe(label("patientAsked"));
  });
});
