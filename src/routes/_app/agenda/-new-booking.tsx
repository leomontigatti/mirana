import { useQuery } from "@tanstack/react-query";
import { useRouteContext } from "@tanstack/react-router";
import { useState } from "react";

import type { FormDialogControl } from "#/components/form-dialog.tsx";
import type { BookingStart, PickedPatient } from "#/lib/booking-draft.ts";
import { getAvailabilityPractitioners } from "#/server/availability.functions.ts";

import { RefusedDialog } from "#/routes/_app/agenda/-appointment-record.tsx";
import { bookingTitle, refusalMessages } from "#/routes/_app/agenda/-booking.tsx";
import type { OverbookingOffice } from "#/routes/_app/agenda/-booking.tsx";
import { BookingWizard } from "#/routes/_app/agenda/-booking-wizard.tsx";

// `Nuevo turno` and `Sobreturno`, from the agenda's header, a free cell or an
// appointment.

/** Each mount's own practitioners read: a count the page's remounts never start over. */
let readings = 0;
const nextReading = () => ++readings;

/** Rendered while `dialog` is `mounted`, keyed by its `opening`. */
export function NewBookingDialog(props: {
  dialog: FormDialogControl;
  /** A clicked free cell, which fixes the time and the room, or the appointment an overbooking goes over. */
  from: BookingStart | null;
  /** The patient, from their own page, or none to ask. */
  patient?: PickedPatient;
  /** Whom it books for: the cell's practitioner, or none for everyone the viewer books for. */
  practitionerId: string | null;
  defaultDate: string;
  /** An overbooking's office: its time is typed, and its room picked outside the schedules. */
  overbooking: OverbookingOffice | null;
  onBooked: () => void;
}) {
  const { viewer } = useRouteContext({ from: "/_app" });
  // Read anew on each opening, and not kept: the booking asks by the list it
  // opens with, which must not miss who was added or archived since the last one.
  // Keyed by this mount, which no opening shares, not even after the agenda is left
  // and its count of openings starts over while an earlier read is still on its way.
  const [reading] = useState(nextReading);
  const { data, isError } = useQuery({
    queryKey: ["availabilityPractitioners", viewer.organizationId, viewer.userId, reading],
    gcTime: 0,
    queryFn: () => getAvailabilityPractitioners(),
  });
  if (!data && !isError) {
    return null;
  }
  if (!data?.ok) {
    return (
      <RefusedDialog
        dialog={props.dialog}
        title={bookingTitle(props.overbooking)}
        description="No se puede dar un turno."
        message={
          data
            ? refusalMessages[data.reason]
            : "No pudimos cargar los profesionales. Probá de nuevo."
        }
      />
    );
  }
  const setup = {
    from: props.from,
    patient: props.patient ?? null,
    practitioners: data.practitioners.filter(
      (one) => props.practitionerId === null || one.id === props.practitionerId,
    ),
    defaultDate: props.defaultDate,
    overbooking: props.overbooking,
  };
  return <BookingWizard dialog={props.dialog} setup={setup} onBooked={props.onBooked} />;
}
