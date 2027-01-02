import { useEffect } from "react";

import { markConversationRead } from "#/server/inbox.functions.ts";

const retryMs = 5000;

/**
 * Marks as read, for the whole practice, what nobody had read in an open conversation, once the page
 * is in view, and tries again until it can. The signal that follows reads the inbox again.
 */
export function useMarkRead(conversationId: string, unreadIds: readonly string[]) {
  const unread = unreadIds.join(",");

  useEffect(() => {
    let isStopped = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    function mark() {
      clearTimeout(retry);
      if (unread === "" || document.hidden) {
        return;
      }
      markConversationRead({ data: { conversationId, messageIds: unread.split(",") } }).catch(
        () => {
          if (!isStopped) {
            retry = setTimeout(mark, retryMs);
          }
        },
      );
    }
    mark();
    document.addEventListener("visibilitychange", mark);
    return () => {
      isStopped = true;
      clearTimeout(retry);
      document.removeEventListener("visibilitychange", mark);
    };
  }, [conversationId, unread]);
}
