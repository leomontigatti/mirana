import { fieldProblems, messageIn, requiredMessage } from "#/components/form-problems.ts";
import { receptionNoteMaxLength } from "#/lib/appointments.ts";
import {
  bookingFieldNames,
  bookingRequestOf,
  overbookingFieldNames,
  overbookingProblem,
  overbookingRequestOf,
  unansweredField,
} from "#/lib/booking-draft.ts";
import type { BookingStep, BookingValues, BookingWarning } from "#/lib/booking-draft.ts";
import type { WorkingTime } from "#/lib/availability.ts";
import { formatTime, practiceTimeZone } from "#/lib/dates.ts";
import { commonRefusals } from "#/lib/refusal-text.ts";
import type { RoomOccupant } from "#/organization/appointment-placement.ts";
import { addAppointment, addOverbooking } from "#/server/appointments.functions.ts";

// What booking a patient sends, and what it says when it is refused, by the form's check or by the
// server. A booking picks a free time; an overbooking types its date and time, and a room when it
// falls outside the practitioner's schedules.

/** What a time says when the server refuses it, whatever put the appointment there. */
export const timeRefusalTexts = {
  notFree: "Ese horario ya no está libre. Elegí otro.",
  timeOff: "El profesional tiene una licencia a esa hora.",
  closed: "La sede está cerrada a esa hora.",
  past: "Esa hora ya pasó.",
};

/** What every form of an appointment says of what any of them can be refused for. */
export const appointmentRefusals = {
  ...commonRefusals,
  forbidden: { text: "Solo recepción, un administrador o el propio profesional pueden hacerlo." },
};

/** Each refusal of a booking under its field; an overbooking's start is typed in its time. */
export function bookingRefusals(isOverbooking: boolean) {
  const when = isOverbooking ? "time" : "start";
  return {
    ...appointmentRefusals,
    notFound: { text: "No encontramos el paciente, el profesional o la prestación." },
    practitionerInactive: { field: "practitionerId", text: "Ese profesional está archivado." },
    patientInactive: { field: "patient", text: "Ese paciente está archivado." },
    medicalServiceInactive: {
      field: "medicalServiceId",
      text: "Esa prestación está archivada.",
    },
    notFree: { field: when, text: timeRefusalTexts.notFree },
    timeOff: { field: when, text: timeRefusalTexts.timeOff },
    closed: { field: when, text: timeRefusalTexts.closed },
    past: { field: when, text: timeRefusalTexts.past },
    roomRequired: { field: "roomId", text: "Elegí un consultorio." },
    roomInactive: { field: "roomId", text: "Ese consultorio está archivado." },
    // An overbooking's room is the field a full room is about.
    roomFull: { field: isOverbooking ? "roomId" : "start", text: "No hay lugar a esa hora." },
  };
}

type BookingReason = keyof ReturnType<typeof bookingRefusals>;

/**
 * Why the room has no space: who holds it at that time. None when the
 * appointment that took it was gone by the time the server looked again.
 */
export function roomFullText(answer: { reason: string; occupants?: readonly RoomOccupant[] }) {
  if (answer.reason !== "roomFull" || !answer.occupants?.length) {
    return null;
  }
  const held = answer.occupants.map(
    ({ practitionerName, kind, start, end }) =>
      `${practitionerName} (${kind === "schedule" ? "horario" : "turno"} de ${formatTime(start, practiceTimeZone)} a ${formatTime(end, practiceTimeZone)})`,
  );
  return `No hay lugar a esa hora: lo ocupa ${held.join(", ")}.`;
}

/** What the forms of an appointment say of a field with something wrong in it. */
export const appointmentTexts = {
  durationMinutes: "Ingresá entre 1 y 720 minutos.",
  start: "Elegí un horario libre.",
  roomId: "Elegí un consultorio.",
  receptionNote: `Hasta ${receptionNoteMaxLength} caracteres.`,
};

/** What a typed date or time says until it is whole. */
function untypedText(field: "date" | "time", typed: string) {
  if (typed === "") {
    return requiredMessage;
  }
  return field === "date" ? "Revisá la fecha." : "Revisá la hora.";
}

/** Why a step cannot go on: what is missing, or what the server would refuse of a typed time. */
export function stepProblems(
  step: BookingStep,
  values: BookingValues,
  overbooking: { working: WorkingTime | undefined } | null,
): Map<string, string> {
  if (step === "when" && overbooking) {
    const problem = overbookingProblem(values, overbooking.working, Date.now());
    if (!problem) {
      return new Map();
    }
    const text =
      problem.reason === "untyped"
        ? untypedText(problem.field, values[problem.field])
        : bookingRefusals(true)[problem.reason].text;
    return new Map([[problem.field, text]]);
  }
  const field = unansweredField(step, values);
  if (!field) {
    return new Map();
  }
  const isWrong = field === "start" || (field === "durationMinutes" && values[field].trim() !== "");
  return new Map([[field, isWrong ? appointmentTexts[field] : requiredMessage]]);
}

/** What the form books, or what its check refused under each field. */
function requestOf(values: BookingValues, isOverbooking: boolean) {
  const parsed = isOverbooking ? overbookingRequestOf(values) : bookingRequestOf(values);
  if (parsed.success) {
    return null;
  }
  const texts = isOverbooking
    ? { ...appointmentTexts, start: untypedText("time", values.time) }
    : appointmentTexts;
  const names = isOverbooking ? overbookingFieldNames : bookingFieldNames;
  return fieldProblems(parsed.error.issues, messageIn(texts), names);
}

/** What the server would refuse of the whole form, empty when it can be sent. */
export const bookingProblems = (values: BookingValues, isOverbooking: boolean) =>
  new Map((requestOf(values, isOverbooking) ?? []).map(({ field, message }) => [field, message]));

/** The patient's other appointments that day are no refusal, but a question. */
type Sent = { ok: true; warnings?: BookingWarning[] } | { ok: false; reason: BookingReason };

async function send(values: BookingValues, isOverbooking: boolean, confirmWarnings: boolean) {
  if (isOverbooking) {
    const request = overbookingRequestOf(values);
    return request.success
      ? addOverbooking({ data: { ...request.data, confirmWarnings } })
      : ({ ok: false, reason: "invalidInput" } as const);
  }
  const request = bookingRequestOf(values);
  return request.success
    ? addAppointment({ data: { ...request.data, confirmWarnings } })
    : ({ ok: false, reason: "invalidInput" } as const);
}

export async function sendBooking(...sent: Parameters<typeof send>): Promise<Sent> {
  const answer = await send(...sent);
  return "warnings" in answer ? { ok: true, warnings: answer.warnings } : answer;
}
