import { createServerFn } from "@tanstack/react-start";

import type { CalendarWeekQuery } from "#/lib/appointments.ts";
import type { AppointmentScope } from "#/organization/calendar-rows.prototype.ts";

import { withOrganization } from "#/server/with-organization.ts";

// PROTOTYPE (prototype/tanstack-db-calendar, never merged): the reads the
// calendar's TanStack DB variant loads its collections through.

export const getCalendarFramePrototype = createServerFn({ method: "GET" })
  .validator((data: CalendarWeekQuery) => data)
  .handler(({ data }) =>
    withOrganization((organization, caller) => organization.prototypeCalendarFrame(caller, data)),
  );

export const getAppointmentRowsPrototype = createServerFn({ method: "GET" })
  .validator((data: AppointmentScope) => data)
  .handler(({ data }) =>
    withOrganization((organization, caller) => organization.prototypeAppointmentRows(caller, data)),
  );

export const getAvailabilityRowsPrototype = createServerFn({ method: "GET" })
  .validator((data: { roomId: string; from: number; to: number }) => data)
  .handler(({ data }) =>
    withOrganization((organization, caller) =>
      organization.prototypeAvailabilityRows(caller, data),
    ),
  );
