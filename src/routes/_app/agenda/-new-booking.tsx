import { Dialog, DialogContent } from "#/components/ui/dialog.tsx";
import { useReadDialog } from "#/hooks/use-read-dialog.ts";
import type { BookingStart, PickedPatient } from "#/lib/booking-draft.ts";
import { getAvailabilityPractitioners } from "#/server/availability.functions.ts";

import { appointmentRefusals } from "#/routes/_app/agenda/-booking-request.ts";
import { BookingWizard } from "#/routes/_app/agenda/-booking-wizard.tsx";

// `Nuevo turno` and `Sobreturno`, from the agenda's header, a free cell, an appointment or a
// patient's page.

/** What a booking opens with. */
export interface BookingOpening {
  /** A clicked free cell, which fixes the time and the room, or the appointment an overbooking goes over. */
  from: BookingStart | null;
  /** The patient, from their own page, or none to ask. */
  patient: PickedPatient | null;
  /** Whom it books for: the cell's practitioner, or none for everyone the viewer books for. */
  practitionerId: string | null;
  defaultDate: string;
  /** An overbooking's rooms: its time is typed, and its room picked outside the schedules. */
  overbooking: { rooms: { id: string; name: string }[] } | null;
}

/** Who can be booked with is read on each opening: it must not miss who was added or archived since. */
const readPractitioners: (
  opening: BookingOpening,
) => ReturnType<typeof getAvailabilityPractitioners> = () => getAvailabilityPractitioners();

export const useNewBooking = () =>
  useReadDialog("booking-open", appointmentRefusals, readPractitioners);

export function NewBookingDialog({ booking }: { booking: ReturnType<typeof useNewBooking> }) {
  const { shown, held } = booking;
  return (
    <Dialog {...shown}>
      <DialogContent size="wide">
        {held && (
          <BookingWizard
            key={held.opening}
            setup={{
              ...held.asked,
              practitioners: held.read.practitioners.filter(
                ({ id }) => held.asked.practitionerId === null || id === held.asked.practitionerId,
              ),
            }}
            onClose={() => shown.onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
