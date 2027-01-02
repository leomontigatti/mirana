import { keepPreviousData, queryOptions } from "@tanstack/react-query";

import { liveKey } from "#/lib/live-updates.ts";
import type { LiveViewer } from "#/lib/live-updates.ts";
import { loaded, loadedOrMissing } from "#/lib/loaded.ts";
import { conversationPageSize } from "#/lib/whatsapp-messages.ts";
import {
  findConversations,
  getConversation,
  getConversations,
  getOpenHandoffs,
} from "#/server/inbox.functions.ts";

// The inbox's live queries (docs/adr/0016-live-updates-by-signal.md): the list, a search of it,
// and an open conversation with its open handoffs. The object decides on each read what the
// member may read (ADR-0013); the signal names no conversation. Each says when it was read, for
// the server and the browser to name its days alike.

/** Which conversations the list shows. */
export type InboxView = "all" | "unread" | "handedOff";

interface InboxList {
  view: InboxView;
  search: string;
  /** How many: `Ver más` asks for a page more. */
  limit: number;
}

export const firstList: InboxList = { view: "all", search: "", limit: conversationPageSize };

/** The conversations the member reads: those of a view, matching a search. */
export function conversationListQuery(viewer: LiveViewer, { view, search, limit }: InboxList) {
  return queryOptions({
    queryKey: liveKey("inbox", viewer, "list", { view, search, limit }),
    queryFn: async () => {
      const shown = { onlyUnread: view === "unread", withHandoff: view === "handedOff", limit };
      const answer =
        search === ""
          ? await getConversations({ data: shown })
          : await findConversations({ data: { ...shown, query: search } });
      return { ...loaded(answer), readAt: Date.now() };
    },
    staleTime: Infinity,
    // The list stays while `Ver más` brings the rest of it.
    placeholderData: keepPreviousData,
  });
}

/** A conversation and the open handoffs the member sees on it; `null` for one they do not read. */
export function conversationQuery(viewer: LiveViewer, conversationId: string) {
  return queryOptions({
    queryKey: liveKey("inbox", viewer, "conversation", conversationId),
    queryFn: async () => {
      const data = { conversationId };
      const [answer, handoffs] = await Promise.all([
        getConversation({ data }),
        getOpenHandoffs({ data }),
      ]);
      const read = !answer.ok && answer.reason === "invalidInput" ? null : loadedOrMissing(answer);
      return (
        read && { ...read, handoffs: handoffs.ok ? handoffs.handoffs : [], readAt: Date.now() }
      );
    },
    staleTime: Infinity,
  });
}

/** An open conversation, as its page reads it. */
export type OpenConversation = NonNullable<
  Awaited<ReturnType<NonNullable<ReturnType<typeof conversationQuery>["queryFn"]>>>
>;
