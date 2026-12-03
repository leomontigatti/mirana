import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vite-plus/test";

import {
  invalidateLiveQueries,
  liveKey,
  liveMessage,
  liveMessageTopics,
  liveTopics,
  reconnectDelayMs,
  topicsToRefresh,
} from "#/lib/live-updates.ts";

describe("what a signal makes the browser read again", () => {
  it("is exactly the topics the signal names", () => {
    expect(topicsToRefresh({ kind: "signal", topics: ["calendar"] })).toEqual(["calendar"]);
    expect(topicsToRefresh({ kind: "signal", topics: ["inbox", "toReschedule"] })).toEqual([
      "inbox",
      "toReschedule",
    ]);
  });

  it("is every topic after a connection opens or a hidden tab shows, since signals may have been missed", () => {
    expect(topicsToRefresh({ kind: "connected" })).toEqual(liveTopics);
    expect(topicsToRefresh({ kind: "visible" })).toEqual(liveTopics);
  });
});

describe("reading a message from the object", () => {
  it("returns the topics it names", () => {
    expect(liveMessageTopics(liveMessage(["calendar", "notifications"]))).toEqual([
      "calendar",
      "notifications",
    ]);
  });

  it("returns none for anything else, so a malformed message refreshes nothing", () => {
    expect(liveMessageTopics("not json")).toEqual([]);
    expect(liveMessageTopics(JSON.stringify({ topics: ["patients"] }))).toEqual([]);
    expect(liveMessageTopics(new ArrayBuffer(2))).toEqual([]);
  });
});

describe("the wait before trying to connect again", () => {
  it("doubles with each failure in a row and stops growing at thirty seconds", () => {
    expect([1, 2, 3, 4].map(reconnectDelayMs)).toEqual([1_000, 2_000, 4_000, 8_000]);
    expect(reconnectDelayMs(20)).toBe(30_000);
  });
});

describe("invalidating the live queries", () => {
  it("marks each live query stale, and no other", async () => {
    const queryClient = new QueryClient();
    const live = liveKey("calendar", "org", "user", "week");
    const other = ["patients", "search", "org", "user"] as const;
    queryClient.setQueryData(live, 1);
    queryClient.setQueryData(other, 2);

    await invalidateLiveQueries(queryClient);

    expect(queryClient.getQueryState(live)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(other)?.isInvalidated).toBe(false);
  });
});

describe("a live query's key", () => {
  it("starts with its topic, then the organization and the user", () => {
    expect(liveKey("inbox", "org-1", "user-1", "list")).toEqual([
      "inbox",
      "org-1",
      "user-1",
      "list",
    ]);
  });
});
