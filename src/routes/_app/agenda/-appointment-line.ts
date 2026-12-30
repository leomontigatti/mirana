import { formatDayHeading, formatTime, practiceTimeZone } from "#/lib/dates.ts";
import type { AppointmentRecord } from "#/organization/appointment-changes.ts";

// What the forms that change an appointment start from.

export type LoadedAppointment = Extract<AppointmentRecord, { ok: true }>;

export interface ChangeFormProps {
  loaded: LoadedAppointment;
  onClose: () => void;
}

/** Which appointment it is, for a dialog's description: who, what, with whom and when. */
export function appointmentLine(appointment: LoadedAppointment["appointment"]): string {
  const when = `${formatDayHeading(appointment.start, practiceTimeZone)}, ${formatTime(appointment.start, practiceTimeZone)}`;
  return `${appointment.patientName} · ${appointment.medicalServiceName} con ${appointment.practitionerName} · ${when}`;
}
