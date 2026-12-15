import { describe, expect, it } from "vite-plus/test";

import { handoffReasonLabel } from "#/lib/handoff-copy.ts";

describe("a handoff's reason", () => {
  it("names only what the patient sent", () => {
    expect(handoffReasonLabel("media", ["image"])).toBe("Mandó una foto");
    expect(handoffReasonLabel("media", ["video"])).toBe("Mandó un video");
    expect(handoffReasonLabel("media", ["document"])).toBe("Mandó un archivo");
  });

  it("names each kind once when the patient sent several", () => {
    expect(handoffReasonLabel("media", ["image", "document", "image"])).toBe(
      "Mandó una foto y un archivo",
    );
    expect(handoffReasonLabel("media", ["image", "video", "document"])).toBe(
      "Mandó una foto, un video y un archivo",
    );
  });

  it("says a held reply was dropped, for either check that held it", () => {
    expect(handoffReasonLabel("heldReply", [], true)).toBe("Respuesta retenida descartada");
    expect(handoffReasonLabel("leakedReply", [], true)).toBe("Respuesta retenida descartada");
    expect(handoffReasonLabel("leakedReply", [], false)).toBe("Respuesta retenida para revisar");
  });

  it("names the media only on a handoff for them", () => {
    expect(handoffReasonLabel("patientAsked", ["image"])).toBe(handoffReasonLabel("patientAsked"));
  });
});
