import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vite-plus/test";

import {
  invalidateLiveQueries,
  invalidateTopic,
  liveKey,
  liveMessageTopics,
  liveTopics,
  readOnVisit,
  reconnectDelayMs,
  topicsToRefresh,
} from "#/lib/live-updates.ts";

const viewer = { organizationId: "org", userId: "user" };

function clientWithOneQueryPerTopic() {
  const queryClient = new QueryClient();
  for (const topic of liveTopics) {
    queryClient.setQueryData(liveKey(topic, viewer, "read"), topic);
  }
  queryClient.setQueryData(["patients", "search", "org", "user"], "patients");
  return queryClient;
}

function isInvalidated(queryClient: QueryClient, key: readonly unknown[]) {
  return queryClient.getQueryState(key)?.isInvalidated;
}

describe("a live query's key", () => {
  it("differs for two members on one topic", () => {
    const other = { organizationId: "org", userId: "someone-else" };

    expect(liveKey("calendar", viewer, "week")).not.toEqual(liveKey("calendar", other, "week"));
  });
});

describe("what the browser reads again", () => {
  it("is only the topics a signal names", () => {
    expect(topicsToRefresh({ kind: "signal", topics: ["calendar"] })).toEqual(["calendar"]);
  });

  it("is every topic after a connection opens or a hidden tab shows, since signals may have been missed", () => {
    expect(topicsToRefresh({ kind: "connected" })).toEqual(liveTopics);
    expect(topicsToRefresh({ kind: "visible" })).toEqual(liveTopics);
  });

  it("is only the queries of the topic signalled", async () => {
    const queryClient = clientWithOneQueryPerTopic();

    await invalidateTopic(queryClient, "calendar");

    expect(
      liveTopics.filter((topic) => isInvalidated(queryClient, liveKey(topic, viewer, "read"))),
    ).toEqual(["calendar"]);
  });

  it("is every live query after a save, and no other", async () => {
    const queryClient = clientWithOneQueryPerTopic();

    await invalidateLiveQueries(queryClient);

    expect(
      liveTopics.every((topic) => isInvalidated(queryClient, liveKey(topic, viewer, "read"))),
    ).toBe(true);
    expect(isInvalidated(queryClient, ["patients", "search", "org", "user"])).toBe(false);
  });

  it("includes a query a loader is still reading, so its older answer is not kept as fresh", async () => {
    const queryClient = new QueryClient();
    const key = liveKey("calendar", viewer, "week");
    const releases: (() => void)[] = [];
    let reads = 0;
    const queryFn = () =>
      new Promise<number>((resolve) => {
        reads += 1;
        const read = reads;
        releases.push(() => resolve(read));
      });
    const loading = queryClient.fetchQuery({ queryKey: key, queryFn, staleTime: Infinity });
    loading.catch(() => undefined);

    await invalidateTopic(queryClient, "calendar");
    releases.forEach((release) => release());
    await loading;
    const reading = queryClient.fetchQuery({ queryKey: key, queryFn, staleTime: Infinity });
    releases.forEach((release) => release());
    await reading;

    expect(reads).toBe(2);
    expect(queryClient.getQueryData(key)).toBe(2);
  });

  it("includes an observed query's first read, which a signal cannot restart, so its answer is read again", async () => {
    const queryClient = new QueryClient();
    const key = liveKey("inbox", viewer, "search");
    const releases: (() => void)[] = [];
    let reads = 0;
    const queryFn = () =>
      new Promise<number>((resolve) => {
        reads += 1;
        const read = reads;
        releases.push(() => resolve(read));
      });
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn,
      staleTime: Infinity,
    });
    const unsubscribe = observer.subscribe(() => undefined);

    const signalled = invalidateTopic(queryClient, "inbox");
    releases.splice(0).forEach((release) => release());
    await vi.waitFor(() => expect(reads).toBe(2));
    releases.splice(0).forEach((release) => release());
    await signalled;
    await vi.waitFor(() => expect(queryClient.getQueryData(key)).toBe(2));
    unsubscribe();
  });
  it("reads a query again once after its first read, however many signals came during it", async () => {
    const queryClient = new QueryClient();
    const key = liveKey("inbox", viewer, "search");
    const releases: (() => void)[] = [];
    let reads = 0;
    const queryFn = () =>
      new Promise<number>((resolve) => {
        reads += 1;
        const read = reads;
        releases.push(() => resolve(read));
      });
    const observer = new QueryObserver(queryClient, {
      queryKey: key,
      queryFn,
      staleTime: Infinity,
    });
    const unsubscribe = observer.subscribe(() => undefined);

    const signalled = [
      invalidateTopic(queryClient, "inbox"),
      invalidateTopic(queryClient, "inbox"),
    ];
    releases.splice(0).forEach((release) => release());
    await vi.waitFor(() => expect(reads).toBeGreaterThan(1));
    releases.splice(0).forEach((release) => release());
    await Promise.all(signalled);
    await vi.waitFor(() => expect(queryClient.getQueryState(key)?.fetchStatus).toBe("idle"));

    expect(reads).toBe(2);
    unsubscribe();
  });
});

describe("a visit's read", () => {
  it("does not join a read already in flight, whose answer may predate the visit", async () => {
    const queryClient = new QueryClient();
    const key = liveKey("notifications", viewer, "list");
    const releases: (() => void)[] = [];
    let reads = 0;
    const queryFn = () =>
      new Promise<number>((resolve) => {
        reads += 1;
        const read = reads;
        releases.push(() => resolve(read));
      });
    const earlier = queryClient.fetchQuery({ queryKey: key, queryFn, staleTime: Infinity });
    earlier.catch(() => undefined);

    const visit = readOnVisit(queryClient, { queryKey: key, queryFn, staleTime: Infinity });
    await vi.waitFor(() => expect(reads).toBe(2));
    releases.splice(0).forEach((release) => release());

    expect(await visit).toBe(2);
  });
});

describe("reading a message from the object", () => {
  it("returns the topics it names", () => {
    expect(liveMessageTopics('{"topics":["calendar","notifications"]}')).toEqual([
      "calendar",
      "notifications",
    ]);
  });

  it("returns none for anything else, so a malformed message refreshes nothing", () => {
    expect(liveMessageTopics("not json")).toEqual([]);
    expect(liveMessageTopics('{"topics":["patients"]}')).toEqual([]);
    expect(liveMessageTopics(new ArrayBuffer(2))).toEqual([]);
  });
});

describe("the wait before trying to connect again", () => {
  it("doubles with each failure in a row and stops growing at thirty seconds", () => {
    expect([1, 2, 3, 4].map(reconnectDelayMs)).toEqual([1_000, 2_000, 4_000, 8_000]);
    expect(reconnectDelayMs(20)).toBe(30_000);
  });
});
