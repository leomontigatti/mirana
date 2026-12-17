import { useQuery } from "@tanstack/react-query";
import { useRouteContext } from "@tanstack/react-router";
import { useState } from "react";

import type { FormDialogControl } from "#/components/form-dialog.tsx";
import { FormDialog, refusalAction, useFormDialog } from "#/components/form-dialog.tsx";
import {
  PatientFields,
  PatientSaveFeedback,
  patientRefusals,
  usePatientRegistration,
} from "#/components/patient-form.tsx";
import type { BookingStart } from "#/lib/booking-draft.ts";
import type { Patient } from "#/organization/patients.ts";
import { getAvailabilityPractitioners } from "#/server/availability.functions.ts";

import { RefusedDialog } from "#/routes/_app/agenda/-appointment-record.tsx";
import { bookingTitle, initialValuesOf, refusalMessages } from "#/routes/_app/agenda/-booking.tsx";
import type { BookingSetup, OverbookingOffice } from "#/routes/_app/agenda/-booking.tsx";
import { pickedPatient } from "#/routes/_app/agenda/-patient-picker.tsx";
import { BookingWizard } from "#/routes/_app/agenda/-booking-wizard.tsx";

// `Nuevo turno` and `Sobreturno`, from the agenda's header, a free cell or an
// appointment. The patient search's `Crear uno nuevo.` swaps it for the
// patient's form; registering brings the patient back, picked, and cancelling
// comes back too, either way with everything the booking held.

/** Mounted while `dialog` is open. */
export function NewBookingDialog(props: {
  dialog: FormDialogControl;
  /** A clicked free cell, which fixes the time and the room, or the appointment an overbooking goes over. */
  from: BookingStart | null;
  /** Whom it books for: the cell's practitioner, or none for everyone the viewer books for. */
  practitionerId: string | null;
  defaultDate: string;
  /** An overbooking's office: its time is typed, and its room picked outside the schedules. */
  overbooking: OverbookingOffice | null;
  onBooked: () => void;
}) {
  const { viewer } = useRouteContext({ from: "/_app" });
  const { data } = useQuery({
    queryKey: ["availabilityPractitioners", viewer.organizationId, viewer.userId],
    queryFn: () => getAvailabilityPractitioners(),
  });
  if (!data) {
    return null;
  }
  if (!data.ok) {
    return (
      <RefusedDialog
        dialog={props.dialog}
        title={bookingTitle(props.overbooking)}
        description="No se puede dar un turno."
        message={refusalMessages[data.reason]}
      />
    );
  }
  const setup = {
    from: props.from,
    practitioners: data.practitioners.filter(
      (one) => props.practitionerId === null || one.id === props.practitionerId,
    ),
    defaultDate: props.defaultDate,
    overbooking: props.overbooking,
  };
  return <BookingOrPatient dialog={props.dialog} setup={setup} onBooked={props.onBooked} />;
}

/** The booking, or in its place the form of the patient it lacks. */
function BookingOrPatient(props: {
  dialog: FormDialogControl;
  setup: BookingSetup;
  onBooked: () => void;
}) {
  const registration = useFormDialog();
  const [held, setHeld] = useState(() => initialValuesOf(props.setup));
  if (registration.open) {
    const back = (patient: Patient) => {
      setHeld({ ...held, patient: pickedPatient(patient) });
      registration.hide();
    };
    return <NewPatientDialog dialog={registration} onRegistered={back} />;
  }
  return (
    <BookingWizard
      dialog={props.dialog}
      setup={props.setup}
      initial={held}
      onNewPatient={(values) => {
        setHeld(values);
        registration.show();
      }}
      onBooked={props.onBooked}
    />
  );
}

/** The patient's form dialog, as the patient's record edits it, to register one. */
function NewPatientDialog(props: {
  dialog: FormDialogControl;
  onRegistered: (patient: Patient) => void;
}) {
  const { dialog } = props;
  const { save, form } = usePatientRegistration(props.onRegistered, (problems) =>
    dialog.showProblems(problems),
  );
  return (
    <FormDialog
      dialog={dialog}
      form={form}
      action={refusalAction(save.pending, patientRefusals(save).at(-1), save.dismiss)}
      title="Nuevo paciente"
      description="Una vez registrado, volvés al turno con el paciente elegido."
      submitLabel="Registrar paciente"
      wide
    >
      <PatientSaveFeedback save={save} confirmLabel="Registrar igual" onUse={props.onRegistered} />
      <PatientFields form={form} full />
    </FormDialog>
  );
}
