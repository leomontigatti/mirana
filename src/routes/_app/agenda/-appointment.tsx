import { Link } from "@tanstack/react-router";
import { useState } from "react";

import { Button } from "#/components/ui/button.tsx";
import { useDialogForm } from "#/components/ui/dialog-form.ts";
import { Dialog, DialogContent, DialogFooter, DialogHeader } from "#/components/ui/dialog.tsx";
import { Facts } from "#/components/ui/facts.tsx";
import { useRefresh } from "#/hooks/use-refresh.ts";
import { useToastAction } from "#/hooks/use-toast-action.ts";
import {
  appointmentStatusLabels,
  cancellationText,
  statusActionLabels,
} from "#/lib/appointment-statuses.ts";
import { formatDayHeading, formatTime, practiceTimeZone } from "#/lib/dates.ts";
import { hasPassed } from "#/lib/time-ranges.ts";
import type { CalendarAppointment } from "#/organization/calendar-week.ts";
import { setAppointmentStatus, undoStatusChange } from "#/server/appointments.functions.ts";

import type { AppointmentChange } from "#/routes/_app/agenda/-appointment-change.tsx";
import { StatusIcon } from "#/routes/_app/agenda/-status.tsx";
import { statusRefusals } from "#/routes/_app/agenda/-status-refusals.ts";

// An appointment clicked on the calendar: what it is, its status and its changes, and the buttons
// for editing it, rescheduling it, cancelling it and an overbooking over it, each in its own dialog.

interface AppointmentActions {
  onClose: () => void;
  /** Its status changed: closes it, unless another one is open by then. */
  onChanged: (appointmentId: string) => void;
  /** Closes this dialog and opens the change's, or the overbooking's, in its place. */
  onChange: (change: AppointmentChange, appointmentId: string) => void;
  onOverbook: (appointment: CalendarAppointment) => void;
}

export function AppointmentDialog(
  props: AppointmentActions & { appointment: CalendarAppointment | null },
) {
  const { appointment, ...actions } = props;
  // Closing clears it: the dialog keeps showing the last one while it fades out.
  const [shown, setShown] = useState(appointment);
  if (appointment && appointment !== shown) {
    setShown(appointment);
  }
  return (
    <Dialog open={appointment !== null} onOpenChange={(open) => !open && props.onClose()}>
      <DialogContent size="wide">
        {shown && <AppointmentDetails key={shown.id} appointment={shown} {...actions} />}
      </DialogContent>
    </Dialog>
  );
}

function AppointmentDetails(props: AppointmentActions & { appointment: CalendarAppointment }) {
  const { appointment } = props;
  const { start, end, practitionerActive } = appointment;
  const [openedAt] = useState(() => Date.now());
  const refresh = useRefresh();
  const statusChange = useToastAction("appointment-status", statusRefusals);
  const { isRunning } = statusChange;
  // Nothing closes the dialog while a status saves.
  useDialogForm({ values: null, isSaving: isRunning });
  return (
    <>
      <DialogHeader
        title={appointment.patientName}
        description={`${formatDayHeading(start, practiceTimeZone)}, ${formatTime(start, practiceTimeZone)} a ${formatTime(end, practiceTimeZone)}${appointment.overbooking ? " · Sobreturno" : ""}`}
      />
      <Facts
        facts={[
          { label: "Estado", value: <Status appointment={appointment} />, wide: true },
          { label: "Prestación", value: appointment.medicalServiceName },
          { label: "Profesional", value: appointment.practitionerName },
          { label: "Consultorio", value: appointment.roomName },
          {
            label: "Nota de recepción",
            value: appointment.receptionNote,
            missing: "Sin nota",
          },
        ]}
      />
      <StatusActions
        {...props}
        isRunning={isRunning}
        run={(call) =>
          void statusChange.run(call, async () => {
            await refresh();
            props.onChanged(appointment.id);
          })
        }
      />
      <DialogFooter
        aside={
          <Button
            variant="ghost"
            render={
              <Link to="/pacientes/$patientId" params={{ patientId: appointment.patientId }} />
            }
          >
            Ver paciente
          </Button>
        }
      >
        {practitionerActive && !hasPassed(start, openedAt) && (
          <Button
            variant="outline"
            disabled={isRunning}
            onClick={() => props.onOverbook(appointment)}
          >
            Dar sobreturno a esta hora
          </Button>
        )}
        {/* Rescheduling is open to whoever may cancel: a booked or confirmed appointment. */}
        {practitionerActive &&
          appointment.patientActive &&
          appointment.actions.includes("cancelled") && (
            <Button
              variant="outline"
              disabled={isRunning}
              onClick={() => props.onChange("reschedule", appointment.id)}
            >
              Reprogramar
            </Button>
          )}
        {practitionerActive && (
          <Button
            variant="outline"
            disabled={isRunning}
            onClick={() => props.onChange("edit", appointment.id)}
          >
            Editar
          </Button>
        )}
      </DialogFooter>
    </>
  );
}

const Status = ({ appointment }: { appointment: CalendarAppointment }) => (
  <>
    <span className="inline-flex items-center gap-1.5 [&_svg]:size-4">
      <StatusIcon status={appointment.status} isNamed />
      {appointmentStatusLabels[appointment.status]}
    </span>
    {appointment.cancelledBy && (
      <span className="text-muted-foreground block">{cancellationText(appointment)}</span>
    )}
  </>
);

/** The status changes the viewer may make now, a button that opens cancelling, and the same-day undo. */
function StatusActions(
  props: AppointmentActions & {
    appointment: CalendarAppointment;
    isRunning: boolean;
    run: (call: () => ReturnType<typeof setAppointmentStatus>) => void;
  },
) {
  const { appointment, isRunning } = props;
  const { id: appointmentId, undoStatus } = appointment;
  const [pressed, setPressed] = useState<string | null>(null);
  if (appointment.actions.length === 0 && !undoStatus) {
    return null;
  }
  const act = (name: string, call: () => ReturnType<typeof setAppointmentStatus>) => {
    setPressed(name);
    props.run(call);
  };
  const buttonProps = (name: string) => ({
    variant: "outline" as const,
    pending: isRunning && pressed === name,
    disabled: isRunning,
  });
  return (
    <div className="flex flex-wrap gap-2">
      {appointment.actions.map((status) => (
        <Button
          key={status}
          {...buttonProps(status)}
          variant={status === "cancelled" ? "destructive" : "outline"}
          onClick={() =>
            status === "cancelled"
              ? props.onChange("cancel", appointmentId)
              : act(status, () => setAppointmentStatus({ data: { appointmentId, status } }))
          }
        >
          {statusActionLabels[status]}
        </Button>
      ))}
      {undoStatus && (
        <Button
          {...buttonProps("undo")}
          onClick={() => act("undo", () => undoStatusChange({ data: { appointmentId } }))}
        >
          Deshacer (volver a {appointmentStatusLabels[undoStatus]})
        </Button>
      )}
    </div>
  );
}
