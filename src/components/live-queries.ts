import { queryOptions } from "@tanstack/react-query";

import { liveKey } from "#/lib/live-updates.ts";
import type { LiveViewer } from "#/lib/live-updates.ts";
import { getToRescheduleCount } from "#/server/appointments.functions.ts";
import { getUnreadConversationCount } from "#/server/inbox.functions.ts";
import { getNotifications, getUnreadNotificationCount } from "#/server/notifications.functions.ts";

// The live queries (docs/adr/0016-live-updates-by-signal.md): read through the server
// functions a loader would call, and read again only when a signal or a save
// invalidates them, so a query is fresh until then.

const minuteMs = 60_000;

/**
 * The sidebar's count of appointments to reschedule; null when the member may
 * not read it. An appointment leaves the list when its start passes, with no
 * write to signal it, so this count is read again, once a minute old, when the shell loads or the
 * tab regains focus.
 */
export function toRescheduleCountQuery(viewer: LiveViewer) {
  return queryOptions({
    queryKey: liveKey("toReschedule", viewer, "count"),
    queryFn: async () => {
      const result = await getToRescheduleCount();
      return result.ok ? result.count : null;
    },
    staleTime: minuteMs,
  });
}

/** The menu's count of conversations with something nobody has read. */
export function unreadConversationCountQuery(viewer: LiveViewer) {
  return queryOptions({
    queryKey: liveKey("inbox", viewer, "unread"),
    queryFn: async () => {
      const result = await getUnreadConversationCount();
      return result.ok ? result.count : 0;
    },
    staleTime: Infinity,
  });
}

/** The notification bell's count of unread notifications. */
export function unreadNotificationCountQuery(viewer: LiveViewer) {
  return queryOptions({
    queryKey: liveKey("notifications", viewer, "unread"),
    queryFn: async () => {
      const result = await getUnreadNotificationCount();
      return result.ok ? result.count : 0;
    },
    staleTime: Infinity,
  });
}

/** The member's notifications, as the notifications page lists them. */
export function notificationListQuery(viewer: LiveViewer) {
  return queryOptions({
    queryKey: liveKey("notifications", viewer, "list"),
    queryFn: () => getNotifications(),
    staleTime: Infinity,
  });
}
