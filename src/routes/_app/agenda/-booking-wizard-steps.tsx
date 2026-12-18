import { useQuery } from "@tanstack/react-query";
import { useRouteContext } from "@tanstack/react-router";
import { useStore } from "@tanstack/react-form";

import type { FieldProblem } from "#/components/form-problems.ts";
import { receptionNoteMaxLength } from "#/lib/appointments.ts";
import type { WorkingTime } from "#/lib/availability.ts";
import {
  overbookingProblem,
  overbookingRoomId,
  typedStart,
  unansweredField,
} from "#/lib/booking-draft.ts";
import type {
  BookingStep,
  BookingValues,
  PickedPatient,
  UnansweredField,
} from "#/lib/booking-draft.ts";
import { formatDayHeading, formatTime, practiceTimeZone } from "#/lib/dates.ts";
import { getMedicalServices } from "#/server/medical-services.functions.ts";

import {
  PatientWarnings,
  durationMessage,
  fieldMessages,
  refusalMessages,
  untypedMessage,
} from "#/routes/_app/agenda/-booking.tsx";
import type { Booking, OverbookingOffice } from "#/routes/_app/agenda/-booking.tsx";
import { usePatientMatches } from "#/routes/_app/agenda/-patient-picker.tsx";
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

/** Why a step cannot go on, under its field: what is missing, or what the server would refuse of a typed time. */
export function stepProblem(
  step: BookingStep,
  values: BookingValues,
  overbooking: { working: WorkingTime | undefined } | null,
): FieldProblem | null {
  if (step === "when" && overbooking) {
    return typedProblem(values, overbooking.working);
  }
  const field = unansweredField(step, values);
  return field && { field, message: unansweredMessage(field, values) };
}

function typedProblem(
  values: BookingValues,
  working: WorkingTime | undefined,
): FieldProblem | null {
  const problem = overbookingProblem(values, working, Date.now());
  return problem && { field: problem.field, message: typedMessage(problem, values) };
}

function typedMessage(
  problem: NonNullable<ReturnType<typeof overbookingProblem>>,
  values: BookingValues,
): string {
  return problem.reason === "untyped"
    ? untypedMessage(problem.field, values[problem.field])
    : refusalMessages[problem.reason];
}

function unansweredMessage(field: UnansweredField, values: BookingValues): string {
  const messages = {
    patient: fieldMessages.patientId,
    practitionerId: fieldMessages.practitionerId,
    medicalServiceId: fieldMessages.medicalServiceId,
    durationMinutes: durationMessage(values.durationMinutes),
    start: fieldMessages.start,
  };
  return messages[field];
}

/** The form's values, the practitioner's medical services, and what each step answered, on one line. */
export function useBookingAnswers(booking: Booking) {
  const { viewer } = useRouteContext({ from: "/_app" });
  const { form, setup } = booking;
  const values = useStore(form.store, (state) => state.values);
  const { practitionerId } = values;
  const { data: services } = useQuery({
    queryKey: ["medicalServices", viewer.organizationId, viewer.userId, practitionerId],
    queryFn: () => getMedicalServices({ data: { practitionerId, includeInactive: false } }),
    select: (result) => (result.ok ? result.medicalServices : []),
    enabled: practitionerId !== "",
  });
  const working = useWorkingTime(setup.overbooking ? practitionerId : "", values.date);
  const serviceName = services?.find((one) => one.id === values.medicalServiceId)?.name;
  const answers: Record<BookingStep, string> = {
    patient: patientAnswer(values.patient),
    practitioner: setup.practitioners
      .filter((one) => one.id === practitionerId)
      .map((one) => one.displayName)
      .join(),
    medicalService: [serviceName, `${values.durationMinutes} min`].filter(Boolean).join(" · "),
    when: whenAnswer(values, setup.overbooking, working),
    confirm: "",
  };
  return { values, services, working, answers };
}

type BookingAnswers = ReturnType<typeof useBookingAnswers>;

const patientAnswer = (patient: PickedPatient | null) =>
  patient ? [patient.name, patient.document].filter(Boolean).join(" · ") : "";

/** `Lunes 5 de enero, 09:00 · Consultorio 1`: the picked start, or an overbooking's typed time and room. */
function whenAnswer(
  values: BookingValues,
  office: OverbookingOffice | null,
  working: WorkingTime | undefined,
): string {
  if (!office) {
    return values.start ? placedAt(values.start.start, values.start.roomName) : "";
  }
  const typed = typedStart(values);
  return typed ? placedAt(typed, roomName(office, overbookingRoomId(values, working))) : "";
}

const roomName = (office: OverbookingOffice, roomId: string | null) =>
  office.rooms.find((one) => one.id === roomId)?.name ?? "El consultorio de su horario";

/** The day, the time and the room, as a summary names them. */
export function placedAt(start: Date, roomName: string): string {
  return `${formatDayHeading(start, practiceTimeZone)}, ${formatTime(start, practiceTimeZone)} · ${roomName}`;
}

interface StepProps {
  booking: Booking;
  answers: BookingAnswers;
  /** Moves on, after a pick that answers the whole step. */
  onPicked: () => void;
  onNewPatient: () => void;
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

function PatientStep({ booking, onPicked, onNewPatient }: StepProps) {
  const { form } = booking;
  return (
    <form.AppField name="patient" listeners={{ onChange: ({ value }) => value && onPicked() }}>
      {(field) => (
        <field.ComboboxField
          label="Paciente"
          placeholder="Buscar por nombre, documento o teléfono"
          clearLabel="Borrar paciente"
          emptyText="Ningún paciente coincide con la búsqueda."
          create={{
            label: "Crear uno nuevo.",
            prompt: "¿No está en la lista?",
            onCreate: onNewPatient,
          }}
          useSearch={usePatientMatches}
          itemLabel={(patient) => patient.name}
          itemKey={(patient) => patient.id}
          itemDetail={(patient) => patient.document ?? null}
        />
      )}
    </form.AppField>
  );
}

function PractitionerStep({ booking, onPicked }: StepProps) {
  const { form, setup } = booking;
  return (
    <form.AppField
      name="practitionerId"
      listeners={{
        onChange: ({ value }) => {
          // The services and the free times are each practitioner's own.
          form.setFieldValue("medicalServiceId", "");
          form.setFieldValue("durationMinutes", "");
          form.setFieldValue("start", null);
          if (value) {
            onPicked();
          }
        },
      }}
    >
      {(field) => (
        <field.ComboboxField
          label="Profesional"
          placeholder="Buscar por nombre"
          clearLabel="Borrar profesional"
          emptyText="Ningún profesional coincide con la búsqueda."
          options={setup.practitioners.map((one) => ({ value: one.id, label: one.displayName }))}
        />
      )}
    </form.AppField>
  );
}

/** The service, and beside it the duration it starts from, narrow: a few digits. */
function ServiceStep({ booking, answers }: StepProps) {
  const { form, setup } = booking;
  const services = answers.services ?? [];
  // A start picked for another duration may not fit; a clicked cell's stays, and the server checks it.
  const dropStart = () => {
    if (form.state.values.start?.start !== setup.from?.start) {
      form.setFieldValue("start", null);
    }
  };
  return (
    <div className="flex items-start gap-3">
      <div className="min-w-0 flex-1">
        <form.AppField
          name="medicalServiceId"
          listeners={{
            onChange: ({ value }) => {
              const chosen = services.find((one) => one.id === value);
              form.setFieldValue("durationMinutes", chosen ? String(chosen.durationMinutes) : "");
              dropStart();
            },
          }}
        >
          {(field) => (
            <field.ComboboxField
              label="Prestación"
              placeholder="Buscar por nombre"
              clearLabel="Borrar prestación"
              emptyText={
                answers.services?.length === 0
                  ? "Este profesional no tiene prestaciones."
                  : "Ninguna prestación coincide con la búsqueda."
              }
              options={services.map((one) => ({
                value: one.id,
                label: one.name,
                detail: `${one.durationMinutes} min`,
              }))}
            />
          )}
        </form.AppField>
      </div>
      <div className="w-32 shrink-0">
        <form.AppField name="durationMinutes" listeners={{ onChange: dropStart }}>
          {(field) => (
            <field.TextField label="Duración (min)" type="number" min={1} max={720} required />
          )}
        </form.AppField>
      </div>
    </div>
  );
}

function WhenStep({ booking, answers, onPicked }: StepProps) {
  const { form, setup } = booking;
  if (setup.overbooking) {
    return (
      <OverbookingWhen booking={booking} values={answers.values} rooms={setup.overbooking.rooms} />
    );
  }
  return (
    <form.Field name="start">
      {(field) => (
        <WeekStartPicker
          practitionerId={answers.values.practitionerId}
          durationMinutes={answers.values.durationMinutes}
          fromDate={answers.values.freeFrom}
          picked={field.state.value}
          onPick={(start) => {
            field.handleChange(start);
            onPicked();
          }}
        />
      )}
    </form.Field>
  );
}

function ConfirmStep({ booking }: StepProps) {
  const { form } = booking;
  return (
    <>
      <form.AppField name="receptionNote">
        {(field) => (
          <field.TextField
            label="Nota de recepción"
            optional
            hint="La información clínica va en la historia clínica, no acá."
            placeholder="Por ejemplo: trae radiografías"
            maxLength={receptionNoteMaxLength}
            size="full"
          />
        )}
      </form.AppField>
      <PatientWarnings
        warnings={booking.answer.warnings}
        pending={booking.pending}
        onConfirm={booking.confirm}
        confirmLabel="Dar turno igual"
      />
    </>
  );
}
