import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";

import { useAppForm } from "#/components/app-form.tsx";
import { fieldProblems, messageIn, requiredMessage } from "#/components/form-problems.ts";
import type { FieldProblem } from "#/components/form-problems.ts";
import { serverAnswer, shownPath } from "#/components/save-failure.ts";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "#/components/shadcn/alert.tsx";
import { Button } from "#/components/shadcn/button.tsx";
import { receptionNoteMaxLength } from "#/lib/appointments.ts";
import { practiceTimeZone } from "#/lib/dates.ts";
import {
  bookingFieldNames,
  bookingRequestOf,
  initialBookingValues,
  overbookingFieldNames,
  overbookingRequestOf,
} from "#/lib/booking-draft.ts";
import type {
  BookingStart,
  BookingValues,
  BookingWarning,
  PickedPatient,
} from "#/lib/booking-draft.ts";
import type { RoomOccupant } from "#/organization/appointment-placement.ts";
import { addAppointment, addOverbooking } from "#/server/appointments.functions.ts";
import { formatTime } from "#/lib/dates.ts";

// Booking a patient, whatever opened the dialog: a free cell clicked on the
// calendar fixes the time, the room and the practitioner free there;
// "Nuevo turno" picks the practitioner, the medical service and then a free
// time for that duration. An overbooking takes a typed date and time instead,
// and a room when it falls outside the practitioner's schedules.

/** The copy for every refusal booking can return. */
export const refusalMessages = {
  unauthenticated: "Tu sesión terminó. Ingresá de nuevo.",
  forbidden: "Solo recepción, un administrador o el propio profesional pueden dar turnos.",
  mustChangePassword: "Elegí una contraseña nueva para continuar.",
  invalidInput: "Revisá los datos ingresados.",
  notFound: "No encontramos el paciente, el profesional o la prestación.",
  practitionerInactive: "Ese profesional está archivado.",
  patientInactive: "Ese paciente está archivado.",
  medicalServiceInactive: "Esa prestación está archivada.",
  notFree: "Ese horario ya no está libre para esa duración. Elegí otro.",
  roomRequired: "Ese horario está fuera de los horarios del profesional: elegí un consultorio.",
  timeOff: "El profesional no atiende a esa hora: tiene una ausencia cargada.",
  closed: "La sede está cerrada a esa hora.",
  past: "Esa hora ya pasó. Elegí una que no haya pasado.",
  roomInactive: "Ese consultorio está archivado.",
};

type RefusalReason = keyof typeof refusalMessages;

/** The refusals about one field, by the form's name for it; the start's is a booking's. */
const refusalFields: Partial<Record<RefusalReason, string>> = {
  patientInactive: "patient",
  practitionerInactive: "practitionerId",
  medicalServiceInactive: "medicalServiceId",
  notFree: "start",
  timeOff: "start",
  closed: "start",
  past: "start",
  roomRequired: "roomId",
  roomInactive: "roomId",
};

/** What the form's check says of each field it refuses. */
export const fieldMessages = {
  patientId: requiredMessage,
  practitionerId: requiredMessage,
  medicalServiceId: requiredMessage,
  start: "Elegí un horario libre.",
  receptionNote: `La nota de recepción puede tener hasta ${receptionNoteMaxLength} caracteres.`,
  roomId: "Elegí un consultorio.",
};

/** What an overbooking's date or time says until it is whole. */
export function untypedMessage(field: "date" | "time", typed: string): string {
  if (typed === "") {
    return requiredMessage;
  }
  return field === "date" ? "Ingresá una fecha válida." : "Ingresá una hora válida.";
}

/**
 * Why the room has no space: who holds it at that time. None when the
 * appointment that took it was gone by the time the server looked again.
 */
export function roomFullMessage(occupants: readonly RoomOccupant[]): string {
  if (occupants.length === 0) {
    return "El consultorio se ocupó a esa hora mientras guardabas. Probá de nuevo.";
  }
  const held = occupants.map(
    (occupant) =>
      `${occupant.practitionerName} (${occupant.kind === "schedule" ? "horario" : "turno"} de ${formatTime(occupant.start, practiceTimeZone)} a ${formatTime(occupant.end, practiceTimeZone)})`,
  );
  return `Ese consultorio no tiene lugar a esa hora. Lo ocupan: ${held.join(", ")}.`;
}

/** The dialog's title, for a booking or an overbooking. */
export const bookingTitle = (office: OverbookingOffice | null) =>
  office ? "Sobreturno" : "Nuevo turno";

/** Where an overbooking can go: the office's rooms. */
export interface OverbookingOffice {
  rooms: { id: string; name: string }[];
}

type BookingRefusal =
  | Exclude<Awaited<ReturnType<typeof addAppointment>>, { ok: true }>
  | Exclude<Awaited<ReturnType<typeof addOverbooking>>, { ok: true }>;

/** What the last attempt answered: warnings to confirm past, or a refusal. */
interface Answer {
  warnings: BookingWarning[] | null;
  refusal: FieldProblem | null;
}

const noAnswer: Answer = { warnings: null, refusal: null };

function answerOf(refusal: BookingRefusal, office: OverbookingOffice | null): Answer {
  return refusal.reason === "patientWarning"
    ? { warnings: refusal.warnings, refusal: null }
    : { warnings: null, refusal: refusalProblem(refusal, office) };
}

type PlainRefusal = Exclude<BookingRefusal, { reason: "patientWarning" }>;

/** A refusal under its field; an overbooking's room is the field a full room is about. */
function refusalProblem(refusal: PlainRefusal, office: OverbookingOffice | null): FieldProblem {
  if (refusal.reason === "roomFull") {
    return roomFullProblem(refusal.occupants, office);
  }
  return { field: refusalField(refusal.reason, office), message: refusalMessages[refusal.reason] };
}

function roomFullProblem(
  occupants: RoomOccupant[],
  office: OverbookingOffice | null,
): FieldProblem {
  // A booking's refusals hold no zone; its office is the default one.
  return { field: office ? "roomId" : "start", message: roomFullMessage(occupants) };
}

/** An overbooking's start is typed in its time. */
function refusalField(reason: RefusalReason, office: OverbookingOffice | null): string {
  const field = refusalFields[reason] ?? "";
  return office && field === "start" ? "time" : field;
}

/** What a duration's check says: none typed, or not a valid one. */
export function durationMessage(typed: string): string {
  return typed.trim() === ""
    ? requiredMessage
    : "La duración tiene que ser un número entero de minutos, entre 1 y 720.";
}

/** What the form books, or what its check refused, under each field. */
function requestOf(values: BookingValues, office: OverbookingOffice | null) {
  const duration = { durationMinutes: durationMessage(values.durationMinutes) };
  if (office) {
    const parsed = overbookingRequestOf(values);
    const messages = messageIn({
      ...fieldMessages,
      ...duration,
      start: untypedMessage("time", values.time),
    });
    return parsed.success
      ? { overbooking: true as const, data: parsed.data }
      : fieldProblems(parsed.error.issues, messages, overbookingFieldNames);
  }
  const parsed = bookingRequestOf(values);
  return parsed.success
    ? { overbooking: false as const, data: parsed.data }
    : fieldProblems(
        parsed.error.issues,
        messageIn({ ...fieldMessages, ...duration }),
        bookingFieldNames,
      );
}

type BookingRequest = Exclude<ReturnType<typeof requestOf>, FieldProblem[]>;

async function send(request: BookingRequest, confirmWarnings: boolean) {
  return request.overbooking
    ? addOverbooking({ data: { ...request.data, confirmWarnings } })
    : addAppointment({ data: { ...request.data, confirmWarnings } });
}

/** What the booking's form starts from and books for. */
export interface BookingSetup {
  /** The clicked free cell, or the appointment an overbooking goes over. */
  from: BookingStart | null;
  /** Set from the patient's own page, which the form does not ask. */
  patient: PickedPatient | null;
  /** Whom the form books for; it asks only when there are several. */
  practitioners: { id: string; displayName: string }[];
  defaultDate: string;
  /** Set for an overbooking. */
  overbooking: OverbookingOffice | null;
}

/** Where the booking's form lives: it shows the form's problems and closes once booked. */
interface BookingHost {
  showProblems: (problems: FieldProblem[]) => void;
  clearProblems: () => void;
  done: () => void;
}

function initialValuesOf(setup: BookingSetup): BookingValues {
  return initialBookingValues(
    setup.from,
    setup.practitioners.map((practitioner) => practitioner.id),
    setup.defaultDate,
    setup.patient,
  );
}

/** The booking's form, with its last answer and its submit. */
export function useBooking(setup: BookingSetup, host: BookingHost) {
  const [initial] = useState(() => initialValuesOf(setup));
  const router = useRouter();
  const queryClient = useQueryClient();
  const [answer, setAnswer] = useState<Answer>(noAnswer);
  const [pending, setPending] = useState(false);

  async function book(values: BookingValues, confirmWarnings: boolean) {
    host.clearProblems();
    setAnswer(noAnswer);
    const request = requestOf(values, setup.overbooking);
    if (Array.isArray(request)) {
      host.showProblems(request);
      return;
    }
    setPending(true);
    const result = await serverAnswer("booking", shownPath(router), () =>
      send(request, confirmWarnings),
    );
    setPending(false);
    if (!result) {
      return;
    }
    if (result.ok) {
      host.done();
      return;
    }
    if (result.reason === "notFree" || result.reason === "past") {
      // The picker drops the start and reads the free times again.
      form.setFieldValue("start", null);
      void queryClient.invalidateQueries({ queryKey: ["freeTimes"] });
    }
    setAnswer(answerOf(result, setup.overbooking));
  }

  const form = useAppForm({
    defaultValues: initial,
    // A warning confirmed after a change would book what it never warned about.
    // A refusal stays until the next submit.
    listeners: { onChange: () => setAnswer((last) => ({ ...last, warnings: null })) },
    onSubmit: ({ value }) => book(value, false),
  });

  return {
    setup,
    form,
    answer,
    clearAnswer: () => setAnswer(noAnswer),
    pending,
    confirm: () => void book(form.state.values, true),
  };
}

export type Booking = ReturnType<typeof useBooking>;

/** The patient's other appointments that day, which the user confirms past. */
export function PatientWarnings(props: {
  warnings: BookingWarning[] | null;
  pending: boolean;
  onConfirm: () => void;
  confirmLabel: string;
}) {
  if (!props.warnings) {
    return null;
  }
  return (
    <Alert variant="warning">
      <AlertTitle>El paciente ya tiene turno ese día</AlertTitle>
      <AlertDescription>
        <ul className="list-disc pl-5">
          {props.warnings.map((warning) => (
            <li key={+warning.start}>
              {formatTime(warning.start, practiceTimeZone)} a{" "}
              {formatTime(warning.end, practiceTimeZone)} con {warning.practitionerName}
              {warning.kind === "overlap" && ", a la misma hora"}
            </li>
          ))}
        </ul>
      </AlertDescription>
      <AlertAction>
        <Button
          type="button"
          size="sm"
          variant="link"
          disabled={props.pending}
          onClick={props.onConfirm}
        >
          {props.confirmLabel}
        </Button>
      </AlertAction>
    </Alert>
  );
}
