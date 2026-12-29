import { Link } from "@tanstack/react-router";
import { useState } from "react";

import { Button } from "#/components/shadcn/button.tsx";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "#/components/shadcn/dialog.tsx";
import type { DayAppointment } from "#/organization/appointments.ts";

import { StatusSection } from "#/routes/_app/agenda/-appointment-status.tsx";
import { formatTime, practiceTimeZone } from "#/lib/dates.ts";

// An appointment clicked on the calendar: what it is and its status, the
// status changes, its room and reception note, and the buttons for editing them,
// rescheduling, cancelling and an overbooking over it, each in its own dialog.

/** The appointment clicked, with its practitioner. */
export interface PickedAppointment {
  appointment: DayAppointment;
  practitioner: { id: string; displayName: string };
}

/** A change to an appointment made in a dialog of its own. */
export type AppointmentChange = "edit" | "reschedule" | "cancel";

export function AppointmentDialog(props: {
  picked: PickedAppointment | null;
  onClose: () => void;
  /** Closes this dialog and opens the change's, or the overbooking's, in its place. */
  onChange: (change: AppointmentChange, appointmentId: string) => void;
  onOverbook: (appointment: DayAppointment) => void;
}) {
  const { picked } = props;
  // Closing clears `picked`: the dialog keeps showing the last one while it fades out.
  const [shown, setShown] = useState(picked);
  if (picked && picked !== shown) {
    setShown(picked);
  }
  return (
    <Dialog open={picked !== null} onOpenChange={(open) => !open && props.onClose()}>
      <DialogContent className="sm:max-w-md">
        {shown && (
          <AppointmentDetails
            // A new appointment starts the dialog over.
            key={shown.appointment.id}
            picked={shown}
            onClose={props.onClose}
            onChange={props.onChange}
            onOverbook={props.onOverbook}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function AppointmentDetails(props: {
  picked: PickedAppointment;
  onClose: () => void;
  onChange: (change: AppointmentChange, appointmentId: string) => void;
  onOverbook: (appointment: DayAppointment) => void;
}) {
  const { appointment, practitioner } = props.picked;
  return (
    <>
      <DialogHeader>
        <DialogTitle>{appointment.patientName}</DialogTitle>
        <DialogDescription>
          {formatTime(appointment.start, practiceTimeZone)} a{" "}
          {formatTime(appointment.end, practiceTimeZone)} con {practitioner.displayName} ·{" "}
          {appointment.medicalServiceName}
          {appointment.overbooking && " · Sobreturno"}
        </DialogDescription>
      </DialogHeader>
      <StatusSection
        appointment={appointment}
        onDone={props.onClose}
        onCancel={() => props.onChange("cancel", appointment.id)}
      />
      <div className="flex flex-col gap-1 text-sm">
        <p>
          <span className="text-muted-foreground">Consultorio:</span> {appointment.roomName}
        </p>
        <p>
          <span className="text-muted-foreground">Nota de recepción:</span>{" "}
          {appointment.receptionNote ?? "sin nota."}
        </p>
      </div>
      <AppointmentLinks
        picked={props.picked}
        onChange={props.onChange}
        onOverbook={props.onOverbook}
      />
    </>
  );
}

/** Editing, rescheduling, an overbooking at its time, and its patient. */
function AppointmentLinks(props: {
  picked: PickedAppointment;
  onChange: (change: AppointmentChange, appointmentId: string) => void;
  onOverbook: (appointment: DayAppointment) => void;
}) {
  const { appointment } = props.picked;
  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" onClick={() => props.onChange("edit", appointment.id)}>
        Editar
      </Button>
      {/* Rescheduling is open to whoever may cancel: a booked or confirmed appointment. */}
      {appointment.actions.includes("cancelled") && (
        <Button variant="outline" onClick={() => props.onChange("reschedule", appointment.id)}>
          Reprogramar
        </Button>
      )}
      <Button variant="outline" onClick={() => props.onOverbook(appointment)}>
        Dar sobreturno a esta hora
      </Button>
      <Button
        variant="ghost"
        nativeButton={false}
        render={<Link to="/pacientes/$patientId" params={{ patientId: appointment.patientId }} />}
      >
        Ver paciente
      </Button>
    </div>
  );
}
