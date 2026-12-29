import { tz } from "@date-fns/tz";
import { CalendarClockIcon, CalendarPlusIcon } from "lucide-react";
import { differenceInCalendarDays } from "date-fns";
import { useRef, useState } from "react";
import type { RefObject } from "react";

import { useFormDialog } from "#/components/form-dialog.tsx";
import { Badge } from "#/components/shadcn/badge.tsx";
import { Button } from "#/components/shadcn/button.tsx";
import { Card, CardContent } from "#/components/shadcn/card.tsx";
import { useRefresh } from "#/hooks/use-refresh.ts";
import { formatDayHeading, formatTime, practiceTimeZone } from "#/lib/dates.ts";
import { patientName } from "#/lib/patients.ts";
import { today } from "#/lib/schedules.ts";
import type { PatientAppointment } from "#/organization/appointments.ts";
import type { PatientIdentity } from "#/organization/patients.ts";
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
export function NextAppointment(props: { appointment: PatientAppointment | null; now: Date }) {
  const { appointment, now } = props;
  const heading = useRef<HTMLHeadingElement>(null);
  return (
    <Card>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h2
            ref={heading}
            tabIndex={-1}
            className="text-muted-foreground text-xs font-medium uppercase outline-none"
          >
            Próximo turno{appointment && ` · ${howFar(appointment.start, now)}`}
          </h2>
          {appointment && <AppointmentBadges appointment={appointment} />}
        </div>
        {appointment ? (
          <AppointmentSummary appointment={appointment} />
        ) : (
          <p className="text-muted-foreground text-sm">No tiene turnos próximos.</p>
        )}
        <AppointmentChanges appointment={appointment} heading={heading} />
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
    </>
  );
}

/** What still can be moved or cancelled: past these, the patient is already in. */
const changeableStatuses: PatientAppointment["status"][] = ["booked", "confirmed"];

/**
 * `Cancelar turno` and `Reprogramar`, and their dialogs, which outlive the
 * buttons: a change can leave another appointment as the next, or none, while
 * its dialog still closes. The focus then goes to the card's heading.
 */
function AppointmentChanges(props: {
  appointment: PatientAppointment | null;
  heading: RefObject<HTMLHeadingElement | null>;
}) {
  const { appointment, heading } = props;
  const reschedule = useFormDialog(heading);
  const cancel = useFormDialog(heading);
  const refresh = useRefresh();
  // The one a dialog opened on, not the one that is next by the time it closes.
  const [openedId, setOpenedId] = useState("");
  const changeable =
    appointment !== null &&
    appointment.mayChange &&
    changeableStatuses.includes(appointment.status);

  // The dialog can close, and give the focus to its button, before the page
  // reads the change that takes the button away.
  const handOver = (buttons: HTMLDivElement | null) => () => {
    if (buttons?.contains(document.activeElement)) {
      queueMicrotask(() => {
        if (!buttons.isConnected) {
          heading.current?.focus();
        }
      });
    }
  };

  const open = (dialog: typeof cancel) => {
    if (appointment) {
      setOpenedId(appointment.id);
      dialog.show();
    }
  };
  const common = {
    appointmentId: openedId,
    onDone: () => void refresh(),
  };
  return (
    <>
      {changeable && (
        // Keyed: another appointment's buttons are new ones, so a button pressed
        // for one never keeps the focus while it comes to mean the next.
        <div key={appointment.id} ref={handOver} className="flex flex-wrap justify-end gap-2">
          <Button variant="destructive" onClick={() => open(cancel)}>
            Cancelar turno
          </Button>
          <Button variant="outline" onClick={() => open(reschedule)}>
            <CalendarClockIcon data-icon="inline-start" aria-hidden />
            Reprogramar
          </Button>
        </div>
      )}
      {reschedule.mounted && (
        <RescheduleDialog key={reschedule.opening} {...common} dialog={reschedule} />
      )}
      {cancel.mounted && <CancelDialog key={cancel.opening} {...common} dialog={cancel} />}
    </>
  );
}

/** The header's `Nuevo turno`: the booking dialog, for this patient. */
export function NewAppointmentButton({ patient }: { patient: PatientIdentity }) {
  const dialog = useFormDialog();
  const refresh = useRefresh();
  return (
    <>
      <Button onClick={() => dialog.show()}>
        <CalendarPlusIcon data-icon="inline-start" aria-hidden />
        <span className="max-sm:sr-only max-lg:group-data-inside/bar:sr-only">Nuevo turno</span>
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
