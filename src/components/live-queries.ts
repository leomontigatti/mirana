import { queryOptions } from "@tanstack/react-query";

import { liveKey } from "#/lib/live-updates.ts";
import { getToRescheduleCount } from "#/server/appointments.functions.ts";
import { getUnreadNotificationCount } from "#/server/notifications.functions.ts";

// The live queries (docs/adr/0016-live-updates-by-signal.md): read through the server
// functions a loader would call, and read again only when a signal or a save
// invalidates them, so a query is fresh until then.

interface Viewer {
  organizationId: string;
  userId: string;
}

/** The sidebar's count of appointments to reschedule; null when the member may not read it. */
export function toRescheduleCountQuery(viewer: Viewer) {
  return queryOptions({
    queryKey: liveKey("toReschedule", viewer.organizationId, viewer.userId, "count"),
    queryFn: async () => {
      const result = await getToRescheduleCount();
      return result.ok ? result.count : null;
    },
    staleTime: Infinity,
  });
}

/** The notification bell's count of unread notifications. */
export function unreadNotificationCountQuery(viewer: Viewer) {
  return queryOptions({
    queryKey: liveKey("notifications", viewer.organizationId, viewer.userId, "unread"),
    queryFn: async () => {
      const result = await getUnreadNotificationCount();
      return result.ok ? result.count : 0;
    },
    staleTime: Infinity,
  });
}
