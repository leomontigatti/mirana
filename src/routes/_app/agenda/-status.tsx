import {
  BanIcon,
  CheckCheckIcon,
  CircleCheckIcon,
  CircleIcon,
  DoorOpenIcon,
  UserXIcon,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { appointmentStatusLabels } from "#/lib/appointment-statuses.ts";
import type { AppointmentStatus } from "#/lib/appointments.ts";

// How an appointment's status reads on the calendar
// (docs/domain/appointments.md § Calendar): an icon only, named for screen readers.

const statusIcons: Record<AppointmentStatus, LucideIcon> = {
  booked: CircleIcon,
  confirmed: CircleCheckIcon,
  checkedIn: DoorOpenIcon,
  attended: CheckCheckIcon,
  noShow: UserXIcon,
  cancelled: BanIcon,
};

/** `isNamed` when its label is beside it. */
export function StatusIcon(props: { status: AppointmentStatus; isNamed?: boolean }) {
  const Icon = statusIcons[props.status];
  return props.isNamed ? (
    <Icon aria-hidden="true" />
  ) : (
    <Icon role="img" aria-label={appointmentStatusLabels[props.status]} />
  );
}
