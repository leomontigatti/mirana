import { queryOptions } from "@tanstack/react-query";

import { liveKey } from "#/lib/live-updates.ts";
import { getConversation, getConversations, getOpenHandoffs } from "#/server/inbox.functions.ts";

// The inbox's live queries (docs/adr/0016-live-updates-by-signal.md): the list and an open
// conversation with its open handoffs. The object decides on each read what the
// member may read (ADR-0013); the signal names no conversation.

interface Viewer {
  organizationId: string;
  userId: string;
}

/** One page of the conversations the member reads, with or without the open-handoff filter. */
export function conversationListQuery(
  viewer: Viewer,
  list: { page: number | undefined; withHandoff: boolean },
) {
  return queryOptions({
    queryKey: liveKey("inbox", viewer.organizationId, viewer.userId, "list", list),
    queryFn: () => getConversations({ data: list }),
    staleTime: Infinity,
  });
}

/** A conversation and the open handoffs the member sees on it. */
export function conversationQuery(viewer: Viewer, conversationId: string) {
  return queryOptions({
    queryKey: liveKey(
      "inbox",
      viewer.organizationId,
      viewer.userId,
      "conversation",
      conversationId,
    ),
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
