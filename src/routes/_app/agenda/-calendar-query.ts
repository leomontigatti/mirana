import { queryOptions } from "@tanstack/react-query";

import { liveKey } from "#/lib/live-updates.ts";
import { getCalendarWeekView } from "#/server/appointments.functions.ts";

// The calendar's week as a live query (docs/adr/0016-live-updates-by-signal.md): the
// loader reads it so the first render is served by the server, and a signal on
// `calendar` or a save reads it again.

interface Viewer {
  organizationId: string;
  userId: string;
}

interface CalendarWeekParams {
  roomId: string | undefined;
  date: string;
  practitionerId: string | undefined;
  medicalServiceId: string | undefined;
  includeCancelledAndNoShow: boolean;
}

/** One room's week, read through the server function a loader would call. */
export function calendarWeekQuery(viewer: Viewer, params: CalendarWeekParams) {
  return queryOptions({
    queryKey: liveKey("calendar", viewer.organizationId, viewer.userId, "week", params),
    queryFn: () => getCalendarWeekView({ data: params }),
    staleTime: Infinity,
  });
}
