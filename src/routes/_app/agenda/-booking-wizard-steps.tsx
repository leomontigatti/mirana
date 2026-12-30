import { useQuery } from "@tanstack/react-query";
import { useRouteContext } from "@tanstack/react-router";
import { useState } from "react";

import { Combobox } from "#/components/ui/combobox.tsx";
import { Field } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import type { WorkingTime } from "#/lib/availability.ts";
import { overbookingRoomId, typedStart } from "#/lib/booking-draft.ts";
import type { BookingStep, BookingValues, PickedPatient } from "#/lib/booking-draft.ts";
import { formatDayHeading, formatTime, practiceTimeZone } from "#/lib/dates.ts";
import { getMedicalServices } from "#/server/medical-services.functions.ts";

import type { Booking, BookingSetup } from "#/routes/_app/agenda/-booking-wizard.tsx";
import { usePatientMatches } from "#/routes/_app/agenda/-patient-picker.tsx";
import { ReceptionNote } from "#/routes/_app/agenda/-reception-note.tsx";
import { WeekStartPicker } from "#/routes/_app/agenda/-week-start-picker.tsx";
import { OverbookingWhen, useWorkingTime } from "#/routes/_app/agenda/-overbooking-when.tsx";

// The booking dialog's steps as the screen shows them: their titles, their
// answers in words and their fields. What they ask and in what order is
// `bookingSteps`' (src/lib/booking-draft.ts).

export const stepTitles: Record<BookingStep, string> = {
  patient: "Paciente",
  practitioner: "Profesional",
  medicalService: "Prestación",
  when: "Día y horario",
  confirm: "Confirmar",
};

/** The practitioner's medical services and working time, and what each step answered, on one line. */
export function useBookingAnswers(setup: BookingSetup, values: BookingValues) {
  const { viewer } = useRouteContext({ from: "/_app" });
  const { practitionerId } = values;
  const { data: services } = useQuery({
    queryKey: ["medicalServices", viewer.organizationId, viewer.userId, practitionerId],
    queryFn: () => getMedicalServices({ data: { practitionerId, includeInactive: false } }),
    select: (result) => (result.ok ? result.medicalServices : []),
    enabled: practitionerId !== "",
  });
  const working = useWorkingTime(setup.overbooking ? practitionerId : "", values.date);
  const lines: Record<BookingStep, string> = {
    patient: patientLine(values.patient),
    practitioner: setup.practitioners.find(({ id }) => id === practitionerId)?.displayName ?? "",
    medicalService: [
      services?.find(({ id }) => id === values.medicalServiceId)?.name,
      `${values.durationMinutes} min`,
    ]
      .filter(Boolean)
      .join(" · "),
    when: whenLine(values, setup.overbooking, working),
    confirm: "",
  };
  return { services, working, lines };
}

const patientLine = (patient: PickedPatient | null) =>
  patient ? [patient.name, patient.document].filter(Boolean).join(" · ") : "";

/** `Lunes 5 de enero, 09:00 · Consultorio 1`: the picked start, or an overbooking's typed time and room. */
function whenLine(
  values: BookingValues,
  overbooking: BookingSetup["overbooking"],
  working: WorkingTime | undefined,
): string {
  if (!overbooking) {
    return values.start ? placedAt(values.start.start, values.start.roomName) : "";
  }
  const typed = typedStart(values);
  const roomId = overbookingRoomId(values, working);
  const room = overbooking.rooms.find(({ id }) => id === roomId);
  return typed ? placedAt(typed, room?.name ?? "El consultorio de su horario") : "";
}

/** The day, the time and the room, as a summary names them. */
export function placedAt(start: Date, roomName: string): string {
  return `${formatDayHeading(start, practiceTimeZone)}, ${formatTime(start, practiceTimeZone)} · ${roomName}`;
}

interface StepProps {
  setup: BookingSetup;
  booking: Booking;
  /** Starts a new patient with the text typed. */
  onNewPatient: (typed: string) => void;
}

const stepComponents = {
  patient: PatientStep,
  practitioner: PractitionerStep,
  medicalService: ServiceStep,
  when: WhenStep,
  confirm: ConfirmStep,
};

export function BookingStepFields({ step, ...props }: StepProps & { step: BookingStep }) {
  const Fields = stepComponents[step];
  return <Fields {...props} />;
}

function PatientStep({ booking, onNewPatient }: StepProps) {
  const { patient } = booking.values;
  const [typed, setTyped] = useState("");
  const { matches, failure, note } = usePatientMatches(typed);
  return (
    <Field label="Paciente" problem={booking.problems.get("patient")}>
      <Combobox
        options={matches?.map(({ id, name, document }) => ({
          value: id,
          label: name,
          detail: document,
        }))}
        value={patient?.id ?? null}
        valueLabel={patient?.name}
        placeholder="Nombre, documento o teléfono"
        emptyText={
          typed.trim() === ""
            ? "Escribí para buscar un paciente."
            : "Ningún paciente coincide con la búsqueda."
        }
        failure={failure}
        note={note}
        onSearch={setTyped}
        onCreate={onNewPatient}
        onValueChange={(id) => {
          const held = booking.change({ patient: matches?.find((one) => one.id === id) ?? null });
          if (held.patient) {
            booking.advance(held);
          }
        }}
      />
    </Field>
  );
}

function PractitionerStep({ setup, booking }: StepProps) {
  return (
    <Field label="Profesional" problem={booking.problems.get("practitionerId")}>
      <Combobox
        options={setup.practitioners.map(({ id, displayName }) => ({
          value: id,
          label: displayName,
        }))}
        value={booking.values.practitionerId || null}
        emptyText="Ningún profesional coincide con la búsqueda."
        onValueChange={(practitionerId) => {
          // The services and the free times are each practitioner's own.
          const held = booking.change({
            practitionerId: practitionerId ?? "",
            medicalServiceId: "",
            durationMinutes: "",
            start: null,
          });
          if (practitionerId) {
            booking.advance(held);
          }
        }}
      />
    </Field>
  );
}

/** The service, and beside it the duration it starts from. */
function ServiceStep({ setup, booking }: StepProps) {
  const { values, problems } = booking;
  const { services } = booking.answers;
  // A start picked for another duration may not fit; a clicked cell's stays, and the server checks it.
  const keptStart = values.start?.start === setup.from?.start ? values.start : null;
  return (
    <>
      <Field label="Prestación" size="half" problem={problems.get("medicalServiceId")}>
        <Combobox
          options={services?.map(({ id, name, durationMinutes }) => ({
            value: id,
            label: name,
            detail: `${durationMinutes} min`,
          }))}
          value={values.medicalServiceId || null}
          emptyText={
            services?.length === 0
              ? "Este profesional no tiene prestaciones."
              : "Ninguna prestación coincide con la búsqueda."
          }
          onValueChange={(medicalServiceId) => {
            const chosen = services?.find(({ id }) => id === medicalServiceId);
            booking.change({
              medicalServiceId: medicalServiceId ?? "",
              durationMinutes: chosen ? String(chosen.durationMinutes) : "",
              start: keptStart,
            });
          }}
        />
      </Field>
      <Field label="Duración en minutos" size="half" problem={problems.get("durationMinutes")}>
        <Input
          inputMode="numeric"
          autoComplete="off"
          value={values.durationMinutes}
          onValueChange={(durationMinutes) => booking.change({ durationMinutes, start: keptStart })}
        />
      </Field>
    </>
  );
}

function WhenStep({ setup, booking }: StepProps) {
  const { values, problems } = booking;
  if (setup.overbooking) {
    return (
      <OverbookingWhen
        values={values}
        rooms={setup.overbooking.rooms}
        problems={problems}
        onChange={booking.change}
      />
    );
  }
  return (
    <WeekStartPicker
      practitionerId={values.practitionerId}
      durationMinutes={values.durationMinutes}
      fromDate={values.freeFrom}
      picked={values.start}
      problem={problems.get("start")}
      onPick={(start) => booking.advance(booking.change({ start }))}
    />
  );
}

function ConfirmStep({ booking }: StepProps) {
  return (
    <ReceptionNote
      value={booking.values.receptionNote}
      problem={booking.problems.get("receptionNote")}
      onChange={(receptionNote) => booking.change({ receptionNote })}
    />
  );
}
