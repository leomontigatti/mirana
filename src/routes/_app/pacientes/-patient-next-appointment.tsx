import { tz } from "@date-fns/tz";
import { CalendarClockIcon, CalendarPlusIcon } from "lucide-react";
import { differenceInCalendarDays } from "date-fns";

import { Badge } from "#/components/ui/badge.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import { HeaderButton } from "#/components/ui/record-page.tsx";
import { formatDayHeading, formatTime, practiceTimeZone } from "#/lib/dates.ts";
import { today } from "#/lib/schedules.ts";
import type { PatientAppointment } from "#/organization/appointments.ts";
import type { PatientIdentity } from "#/organization/patients.ts";
import {
  AppointmentChangeDialog,
  useAppointmentChange,
} from "#/routes/_app/agenda/-appointment-change.tsx";
import { NewBookingDialog, useNewBooking } from "#/routes/_app/agenda/-new-booking.tsx";
import { pickedPatient } from "#/routes/_app/agenda/-patient-picker.tsx";

// The patient page's appointment dialogs: the next appointment's `Reprogramar`
// and `Cancelar turno`, and the header's `Nuevo turno`.

/** The reminder's state, as its badge says it (docs/agents/style-guide.md, Badges). */
const reminderBadges = {
  sent: { label: "Recordatorio enviado", variant: "info" },
  queued: { label: "Recordatorio programado", variant: "secondary" },
  failed: { label: "Recordatorio no enviado", variant: "destructive" },
} as const;

/** `hoy`, `mañana` or `en 5 días`, by the practice's calendar. */
function howFar(start: Date, now: Date): string {
  const days = differenceInCalendarDays(start, now, { in: tz(practiceTimeZone) });
  if (days <= 0) {
    return "hoy";
  }
  return days === 1 ? "mañana" : `en ${days} días`;
}

/** The next appointment, large, with its two most used changes, each in a dialog. */
export function NextAppointment(props: { appointment: PatientAppointment | null; now: Date }) {
  const { appointment, now } = props;
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          Próximo turno
          {appointment && (
            <span className="text-muted-foreground font-normal">
              {" "}
              · {howFar(appointment.start, now)}
            </span>
          )}
        </CardTitle>
        {appointment && (
          <CardAction>
            <AppointmentBadges appointment={appointment} />
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {appointment ? (
          <AppointmentSummary appointment={appointment} />
        ) : (
          <p className="text-muted-foreground">No tiene turnos próximos.</p>
        )}
        <AppointmentChanges appointment={appointment} />
      </CardContent>
    </Card>
  );
}

function AppointmentBadges({ appointment }: { appointment: PatientAppointment }) {
  const reminder = appointment.reminder && reminderBadges[appointment.reminder];
  return (
    <div className="flex flex-wrap gap-1">
      {appointment.overbooking && <Badge variant="outline">Sobreturno</Badge>}
      {reminder && <Badge variant={reminder.variant}>{reminder.label}</Badge>}
    </div>
  );
}

function AppointmentSummary({ appointment }: { appointment: PatientAppointment }) {
  return (
    <div className="flex flex-col gap-1">
      <p className="text-lg leading-snug font-semibold">
        {formatDayHeading(appointment.start, practiceTimeZone)},{" "}
        {formatTime(appointment.start, practiceTimeZone)}
      </p>
      <p className="text-muted-foreground">
        {appointment.medicalServiceName} con {appointment.practitionerName} · {appointment.roomName}
      </p>
    </div>
  );
}

/** What still can be moved or cancelled: past these, the patient is already in. */
const changeableStatuses: PatientAppointment["status"][] = ["booked", "confirmed"];

/**
 * `Cancelar turno` and `Reprogramar`, and their dialog, which outlives the
 * buttons: a change can leave another appointment as the next, or none, while
 * it still closes.
 */
function AppointmentChanges({ appointment }: { appointment: PatientAppointment | null }) {
  const change = useAppointmentChange();
  const isChangeable =
    appointment !== null &&
    appointment.mayChange &&
    changeableStatuses.includes(appointment.status);
  return (
    <>
      {isChangeable && (
        // Keyed: another appointment's buttons are new ones, so a button pressed
        // for one never keeps the focus while it comes to mean the next.
        <div key={appointment.id} className="flex flex-wrap justify-end gap-2">
          <Button
            variant="destructive"
            onClick={() => change.open({ change: "cancel", appointmentId: appointment.id })}
          >
            Cancelar turno
          </Button>
          <Button
            variant="outline"
            onClick={() => change.open({ change: "reschedule", appointmentId: appointment.id })}
          >
            <CalendarClockIcon aria-hidden="true" /> Reprogramar
          </Button>
        </div>
      )}
      <AppointmentChangeDialog change={change} />
    </>
  );
}

/** The header's `Nuevo turno`: the booking dialog, for this patient. */
export function NewAppointmentButton({ patient }: { patient: PatientIdentity }) {
  const booking = useNewBooking();
  return (
    <>
      <HeaderButton
        icon={CalendarPlusIcon}
        label="Nuevo turno"
        onClick={() =>
          booking.open({
            from: null,
            patient: pickedPatient(patient),
            practitionerId: null,
            defaultDate: today(practiceTimeZone),
            overbooking: null,
          })
        }
      />
      <NewBookingDialog booking={booking} />
    </>
  );
}
