import type { FetchQueryOptions, QueryClient, QueryKey } from "@tanstack/react-query";
import * as z from "zod";

// The live channel's vocabulary (docs/adr/0016-live-updates-by-signal.md): what a signal
// names, what a screen does with it, and how the browser comes back after a
// drop. A signal names a topic and never data.

/** What changed, as the object names it: each topic's queries read their data again. */
export const liveTopics = [
  "calendar",
  "inbox",
  "notifications",
  "patientPage",
  "toReschedule",
] as const;

export type LiveTopic = (typeof liveTopics)[number];

/** What a screen dispatches on the window when the member may open the channel they were refused: it connects at once. */
export const liveReconnectEvent = "mirana:live-reconnect";

/** The Worker's path for the live channel's WebSocket. */
export const livePath = "/api/live";

const liveMessageSchema = z.object({ topics: z.array(z.enum(liveTopics)) });

/** What the object sends the browser after a call or an alarm that changed `topics`. */
export function liveMessage(topics: readonly LiveTopic[]): string {
  return JSON.stringify({ topics });
}

/** The topics a message from the object names; none for anything else. */
export function liveMessageTopics(data: unknown): readonly LiveTopic[] {
  if (typeof data !== "string") {
    return [];
  }
  try {
    const parsed = liveMessageSchema.safeParse(JSON.parse(data));
    return parsed.success ? parsed.data.topics : [];
  } catch {
    return [];
  }
}

/**
 * A live query's key. It starts with its topic, which is what an invalidation
 * matches, and carries the organization and the user so one member's data is
 * never served to another's session.
 */
export function liveKey(topic: LiveTopic, viewer: LiveViewer, ...rest: readonly unknown[]) {
  return [topic, viewer.organizationId, viewer.userId, ...rest] as const;
}

/** What the browser heard or did that bears on its live queries. */
export type LiveEvent =
  | { kind: "signal"; topics: readonly LiveTopic[] }
  | { kind: "connected" }
  | { kind: "visible" };

/**
 * The topics whose queries are read again after `event`: a signal's own, and
 * every topic after a connection opens or a hidden tab shows, since signals may
 * have been missed meanwhile.
 */
export function topicsToRefresh(event: LiveEvent): readonly LiveTopic[] {
  return event.kind === "signal" ? event.topics : liveTopics;
}

/** Who a live query belongs to: part of every key. */
export interface LiveViewer {
  organizationId: string;
  userId: string;
}

/** The reads already set to be marked stale once they land. */
const readsFollowedUp = new WeakSet<Promise<unknown>>();

/**
 * Reads the queries of `topic` that are on screen again, in the background. A
 * read a signal cannot restart (a loader's, as a week opens, or the first of a
 * query on screen, which has no answer yet to cancel) is marked stale again
 * once it lands: its answer may predate the change.
 */
export async function invalidateTopic(queryClient: QueryClient, topic: LiveTopic): Promise<void> {
  const loading = queryClient.getQueryCache().findAll({
    queryKey: [topic],
    predicate: (query) =>
      query.state.fetchStatus === "fetching" &&
      (!query.isActive() || query.state.data === undefined),
  });
  for (const query of loading) {
    const read = query.promise;
    // One read again covers every signal that came during the read.
    if (!read || readsFollowedUp.has(read)) {
      continue;
    }
    readsFollowedUp.add(read);
    void read
      .catch(() => undefined)
      .then(() => queryClient.invalidateQueries({ queryKey: query.queryKey, exact: true }));
  }
  await queryClient.invalidateQueries({ queryKey: [topic] });
}

/**
 * Reads a live query for a page being visited, even when the cache holds an
 * answer or a read is in flight: either may predate a change no signal on its
 * topic reports.
 */
export async function readOnVisit<TQueryFnData, TData, TQueryKey extends QueryKey>(
  queryClient: QueryClient,
  options: FetchQueryOptions<TQueryFnData, Error, TData, TQueryKey>,
) {
  await queryClient.cancelQueries({ queryKey: options.queryKey, exact: true });
  return queryClient.fetchQuery({ ...options, staleTime: 0 });
}

/** Reads every live query on screen again: what a save does, since it cannot say what it changed. */
export async function invalidateLiveQueries(queryClient: QueryClient): Promise<void> {
  await Promise.all(liveTopics.map((topic) => invalidateTopic(queryClient, topic)));
}

const firstRetryMs = 1_000;
const longestRetryMs = 30_000;

/** How long to wait before the next try to connect, after `failures` in a row: doubling, capped. */
export function reconnectDelayMs(failures: number): number {
  return Math.min(longestRetryMs, firstRetryMs * 2 ** Math.max(0, failures - 1));
}
