import { describe, expect, it } from "vite-plus/test";

import { readChannelEvents } from "#/lib/channel-events.ts";

describe("reading the channel's events", () => {
  it("stores the statuses mirana tracks and skips one it does not, such as deleted", () => {
    const { events } = readChannelEvents([
      { kind: "status", whatsappId: "wamid.a", status: "read", at: 1, recipient: null, errors: [] },
      {
        kind: "status",
        whatsappId: "wamid.b",
        status: "deleted",
        at: 2,
        recipient: null,
        errors: [],
      },
    ]);

    expect(events.statuses).toEqual([{ whatsappId: "wamid.a", status: "read", at: 1 }]);
  });

  it("stores a template's review in mirana's status and skips an event it does not store", () => {
    const { events } = readChannelEvents([
      { kind: "templateStatus", metaId: "1", event: "REJECTED", reason: "INVALID_FORMAT" },
      { kind: "templateStatus", metaId: "2", event: "FLAGGED", reason: null },
    ]);

    expect(events.templateStatuses).toEqual([
      { metaId: "1", status: "rejected", reason: "INVALID_FORMAT" },
    ]);
  });

  it("stores a template's move to another category, not the warning of one to come", () => {
    const { events } = readChannelEvents([
      { kind: "templateCategory", metaId: "1", previousCategory: "UTILITY", category: "MARKETING" },
      { kind: "templateCategory", metaId: "2", previousCategory: null, category: "MARKETING" },
    ]);

    expect(events.templateCategories).toEqual([{ metaId: "1", category: "MARKETING" }]);
  });
});
