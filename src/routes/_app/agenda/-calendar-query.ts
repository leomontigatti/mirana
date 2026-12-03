import { queryOptions } from "@tanstack/react-query";

import { liveKey } from "#/lib/live-updates.ts";
import type { LiveViewer } from "#/lib/live-updates.ts";
import { getCalendarWeekView } from "#/server/appointments.functions.ts";

// The calendar's week as a live query (docs/adr/0016-live-updates-by-signal.md): the
// loader reads it so the first render is served by the server, and a signal on
// `calendar` or a save reads it again.

interface CalendarWeekParams {
  roomId: string | undefined;
  date: string;
  practitionerId: string | undefined;
  medicalServiceId: string | undefined;
  includeCancelledAndNoShow: boolean;
}

// A card's actions depend on the clock (a no-show can be marked once the start has passed), with
// no write to signal it, so a week shown again (a navigation, the tab's focus) is read again once
// a minute old. An agenda left open and untouched keeps its week until one of those.
const weekStaleMs = 60_000;

/** One room's week, read through the server function a loader would call. */
export function calendarWeekQuery(viewer: LiveViewer, params: CalendarWeekParams) {
  return queryOptions({
    queryKey: liveKey("calendar", viewer, "week", params),
    queryFn: () => getCalendarWeekView({ data: params }),
    staleTime: weekStaleMs,
  });
}
