import { useQuery } from "@tanstack/react-query";
import { useRouteContext } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { ErrorAlert } from "#/components/admin-form.tsx";
import type { FormDialogControl } from "#/components/form-dialog.tsx";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "#/components/shadcn/dialog.tsx";
import { formatDayHeading, formatTime, practiceTimeZone } from "#/lib/dates.ts";
import { getAppointmentRecord } from "#/server/appointments.functions.ts";
import type { AppointmentRecord } from "#/organization/appointment-changes.ts";

// What an appointment's dialogs share: `Editar turno`, `Reprogramar turno` and
// `Cancelar turno`, opened from the calendar or the `A reprogramar` list.

const refusalMessages = {
  unauthenticated: "Tu sesión terminó. Ingresá de nuevo.",
  forbidden: "Solo recepción, un administrador o el propio profesional pueden cambiar el turno.",
  mustChangePassword: "Elegí una contraseña nueva para continuar.",
  invalidInput: "No encontramos ese turno.",
  notFound: "No encontramos ese turno.",
};

export type LoadedAppointment = Extract<AppointmentRecord, { ok: true }>;

/** What an appointment's dialog takes, wherever it opens from. Rendered while `dialog` is `mounted`. */
export interface AppointmentDialogProps {
  appointmentId: string;
  dialog: FormDialogControl;
  onDone: () => void;
}

/** The dialog's form once the appointment loads, or why it cannot be changed. */
export function WithAppointment(props: {
  appointmentId: string;
  dialog: FormDialogControl;
  title: string;
  children: (loaded: LoadedAppointment) => ReactNode;
}) {
  const { viewer } = useRouteContext({ from: "/_app" });
  const { data, isError } = useQuery({
    queryKey: ["appointmentRecord", viewer.organizationId, viewer.userId, props.appointmentId],
    queryFn: () => getAppointmentRecord({ data: { appointmentId: props.appointmentId } }),
    // Read again on each opening: a form starts from what the appointment holds now.
    gcTime: 0,
  });
  if (data?.ok) {
    return props.children(data);
  }
  if (!data && !isError) {
    return null;
  }
  return (
    <RefusedDialog
      dialog={props.dialog}
      title={props.title}
      description="No se puede cambiar este turno."
      message={data ? refusalMessages[data.reason] : "No pudimos cargar el turno. Probá de nuevo."}
    />
  );
}

/** In place of a dialog's form, why it cannot open. */
export function RefusedDialog(props: {
  dialog: FormDialogControl;
  title: string;
  description: string;
  message: string;
}) {
  return (
    <Dialog
      open={props.dialog.open}
      onOpenChange={(open) => !open && props.dialog.hide()}
      onOpenChangeComplete={(open) => !open && props.dialog.unmount()}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{props.title}</DialogTitle>
          <DialogDescription>{props.description}</DialogDescription>
        </DialogHeader>
        <ErrorAlert message={props.message} />
      </DialogContent>
    </Dialog>
  );
}

/** Which appointment it is, for a dialog's description: who, what, with whom and when. */
export function appointmentLine(appointment: LoadedAppointment["appointment"]): string {
  const when = `${formatDayHeading(appointment.start, practiceTimeZone)}, ${formatTime(appointment.start, practiceTimeZone)}`;
  return `${appointment.patientName} · ${appointment.medicalServiceName} con ${appointment.practitionerName} · ${when}`;
}
