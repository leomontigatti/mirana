import { queryOptions } from "@tanstack/react-query";

import { liveKey } from "#/lib/live-updates.ts";
import type { LiveViewer } from "#/lib/live-updates.ts";
import {
  findConversations,
  getConversation,
  getConversations,
  getOpenHandoffs,
} from "#/server/inbox.functions.ts";

// The inbox's live queries (docs/adr/0016-live-updates-by-signal.md): the list, a search of it,
// and an open conversation with its open handoffs. The object decides on each read what the
// member may read (ADR-0013); the signal names no conversation.

/** One page of the conversations the member reads, with or without the open-handoff filter. */
export function conversationListQuery(
  viewer: LiveViewer,
  list: { page: number | undefined; withHandoff: boolean },
) {
  return queryOptions({
    queryKey: liveKey("inbox", viewer, "list", list),
    queryFn: () => getConversations({ data: list }),
    staleTime: Infinity,
  });
}

/** The conversations matching `search.query`, with or without the open-handoff filter. */
export function conversationSearchQuery(
  viewer: LiveViewer,
  search: { query: string; withHandoff: boolean },
) {
  return queryOptions({
    queryKey: liveKey("inbox", viewer, "search", search),
    queryFn: () => findConversations({ data: search }),
    staleTime: Infinity,
  });
}

/** A conversation and the open handoffs the member sees on it. */
export function conversationQuery(viewer: LiveViewer, conversationId: string) {
  return queryOptions({
    queryKey: liveKey("inbox", viewer, "conversation", conversationId),
    queryFn: async () => {
      const data = { conversationId };
      const [conversation, handoffs] = await Promise.all([
        getConversation({ data }),
        getOpenHandoffs({ data }),
      ]);
      return { conversation, handoffs };
    },
    staleTime: Infinity,
  });
}
