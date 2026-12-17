import { tz } from "@date-fns/tz";
import { CalendarClockIcon, CalendarPlusIcon } from "lucide-react";
import { differenceInCalendarDays } from "date-fns";
import { useState } from "react";

import { useFormDialog } from "#/components/form-dialog.tsx";
import { Badge } from "#/components/ui/badge.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardContent } from "#/components/ui/card.tsx";
import { useRefresh } from "#/hooks/use-refresh.ts";
import { formatDayHeading, formatTime, practiceTimeZone } from "#/lib/dates.ts";
import { patientName } from "#/lib/patients.ts";
import { today } from "#/lib/schedules.ts";
import type { PatientAppointment } from "#/organization/appointments.ts";
import type { Patient } from "#/organization/patients.ts";
import { CancelDialog } from "#/routes/_app/agenda/-cancel.tsx";
import { NewBookingDialog } from "#/routes/_app/agenda/-new-booking.tsx";
import { RescheduleDialog } from "#/routes/_app/agenda/-reschedule.tsx";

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
export function NextAppointment({ appointment }: { appointment: PatientAppointment | null }) {
  // Read once: how far the appointment is does not need to tick.
  const [now] = useState(() => new Date());
  return (
    <Card>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h2 className="text-muted-foreground text-xs font-medium uppercase">
            Próximo turno{appointment && ` · ${howFar(appointment.start, now)}`}
          </h2>
          {appointment && <AppointmentBadges appointment={appointment} />}
        </div>
        {appointment ? (
          <AppointmentSummary key={appointment.id} appointment={appointment} />
        ) : (
          <p className="text-muted-foreground text-sm">No tiene turnos próximos.</p>
        )}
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
    <>
      <div className="flex flex-col gap-1">
        <p className="text-xl font-semibold">
          {formatDayHeading(appointment.start, practiceTimeZone)},{" "}
          {formatTime(appointment.start, practiceTimeZone)}
        </p>
        <p className="text-muted-foreground text-sm">
          {appointment.medicalServiceName} con {appointment.practitionerName} ·{" "}
          {appointment.roomName}
        </p>
      </div>
      {changeableStatuses.includes(appointment.status) && (
        <AppointmentChanges appointmentId={appointment.id} />
      )}
    </>
  );
}

/** What still can be moved or cancelled: past these, the patient is already in. */
const changeableStatuses: PatientAppointment["status"][] = ["booked", "confirmed"];

function AppointmentChanges({ appointmentId }: { appointmentId: string }) {
  const reschedule = useFormDialog();
  const cancel = useFormDialog();
  const refresh = useRefresh();
  const common = { appointmentId, onDone: () => void refresh() };
  return (
    <div className="flex flex-wrap justify-end gap-2">
      <Button variant="destructive" onClick={() => cancel.show()}>
        Cancelar turno
      </Button>
      <Button variant="outline" onClick={() => reschedule.show()}>
        <CalendarClockIcon data-icon="inline-start" aria-hidden />
        Reprogramar
      </Button>
      {reschedule.mounted && (
        <RescheduleDialog key={reschedule.opening} {...common} dialog={reschedule} />
      )}
      {cancel.mounted && <CancelDialog key={cancel.opening} {...common} dialog={cancel} />}
    </div>
  );
}

/** The header's `Nuevo turno`: the booking dialog, for this patient. */
export function NewAppointmentButton({ patient }: { patient: Patient }) {
  const dialog = useFormDialog();
  const refresh = useRefresh();
  return (
    <>
      <Button onClick={() => dialog.show()}>
        <CalendarPlusIcon data-icon="inline-start" aria-hidden />
        <span className="max-sm:sr-only">Nuevo turno</span>
      </Button>
      {dialog.mounted && (
        <NewBookingDialog
          key={dialog.opening}
          dialog={dialog}
          from={null}
          patient={{ id: patient.id, name: patientName(patient) }}
          practitionerId={null}
          defaultDate={today(practiceTimeZone)}
          overbooking={null}
          onBooked={() => void refresh()}
        />
      )}
    </>
  );
}
