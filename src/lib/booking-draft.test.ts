import { describe, expect, it } from "vite-plus/test";

import {
  asksBookingTime,
  bookingRequestOf,
  bookingSteps,
  dayBlock,
  freeWeekOf,
  freeWeekQueryOf,
  hoursOn,
  firstFreeWeek,
  initialBookingValues,
  nextBookingStep,
  refusedAt,
  overbookingProblem,
  overbookingRequestOf,
  overbookingRoomId,
  rescheduleRequestOf,
  shownFreeDay,
  stepOfField,
  stepStateOf,
  typedRoomId,
  unansweredField,
  withPractitioner,
  withService,
  workingMonthQueryOf,
} from "#/lib/booking-draft.ts";
import type { WorkingTime } from "#/lib/availability.ts";
import type { BookingValues } from "#/lib/booking-draft.ts";

const uuid = (n: number) => `6f1c2b9e-4a3d-4e8f-9b2a-1c3d5e7f9a${String(n).padStart(2, "0")}`;
const juan = uuid(1);
const lucia = uuid(2);
const maria = { id: uuid(4), name: "María Fernández" };
const room3 = uuid(5);
const nine = { start: new Date("2099-01-05T12:00:00Z"), roomName: "Consultorio 1" };
const consulta = { id: uuid(3), durationMinutes: 40 };

describe("a new booking form", () => {
  it("starts from a clicked free cell with its start, and its only free practitioner", () => {
    expect(initialBookingValues(nine, [juan], "2099-01-05")).toMatchObject({
      practitionerId: juan,
      start: nine,
      medicalServiceId: "",
      durationMinutes: "",
    });
    expect(initialBookingValues(nine, [juan, lucia], "2099-01-05")).toMatchObject({
      practitionerId: "",
      start: nine,
    });
  });

  it("takes the medical service the calendar is narrowed to, with its duration", () => {
    expect(
      initialBookingValues({ ...nine, medicalService: consulta }, [juan], "2099-01-05"),
    ).toMatchObject({ medicalServiceId: consulta.id, durationMinutes: "40" });
  });

  it("gives an overbooking the start's local date and time, or the date viewed", () => {
    expect(initialBookingValues(nine, [juan], "2099-01-12")).toMatchObject({
      date: "2099-01-05",
      time: "09:00",
    });
    expect(initialBookingValues(null, [juan], "2099-01-12")).toMatchObject({
      date: "2099-01-12",
      time: "",
      start: null,
    });
  });

  it("starts with the patient whose page it opened from", () => {
    expect(initialBookingValues(null, [juan], "2099-01-12", maria).patient).toEqual(maria);
    expect(initialBookingValues(null, [juan], "2099-01-12").patient).toBeNull();
  });
});

const ready: BookingValues = {
  ...initialBookingValues(nine, [juan], "2099-01-05"),
  patient: maria,
  medicalServiceId: consulta.id,
  durationMinutes: "40",
  receptionNote: "Trae estudios",
};

function refusedPaths(result: { success: boolean; error?: { issues: { path: PropertyKey[] }[] } }) {
  return result.error?.issues.map((issue) => issue.path.join(".")) ?? [];
}

describe("an answer changed", () => {
  const picked = { start: new Date("2099-01-05T13:00:00Z"), roomName: "Consultorio 1" };
  const answered: BookingValues = {
    ...initialBookingValues({ ...nine, medicalService: consulta }, [juan], "2099-01-05"),
    start: picked,
  };

  it("drops what belongs to the practitioner before", () => {
    expect(withPractitioner(answered, lucia)).toEqual({
      ...answered,
      practitionerId: lucia,
      medicalServiceId: "",
      durationMinutes: "",
      start: null,
    });
  });

  it("drops a time picked for another duration, but a clicked cell's stays", () => {
    expect(withService(answered, { durationMinutes: "60" }, nine)).toEqual({
      ...answered,
      durationMinutes: "60",
      start: null,
    });
    expect(withService({ ...answered, start: nine }, { durationMinutes: "60" }, nine).start).toBe(
      nine,
    );
  });
});

describe("what a booking form books", () => {
  it("books the patient, practitioner, medical service, duration and start", () => {
    expect(bookingRequestOf(ready).data).toEqual({
      patientId: maria.id,
      practitionerId: juan,
      medicalServiceId: consulta.id,
      start: nine.start,
      durationMinutes: 40,
      receptionNote: "Trae estudios",
    });
  });

  it("refuses what is missing, and a duration outside 1 to 720 minutes", () => {
    const empty = initialBookingValues(null, [], "2099-01-05");
    expect(refusedPaths(bookingRequestOf(empty))).toEqual([
      "patientId",
      "practitionerId",
      "medicalServiceId",
      "start",
      "durationMinutes",
    ]);
    expect(refusedPaths(bookingRequestOf({ ...ready, durationMinutes: "721" }))).toEqual([
      "durationMinutes",
    ]);
  });
});

describe("what an overbooking form books", () => {
  const typed = { ...ready, start: null, date: "2099-01-05", time: "09:10" };

  it("books the local date and time in the practice's zone, in the schedule's room unless one is picked", () => {
    expect(overbookingRequestOf(typed).data).toMatchObject({
      start: new Date("2099-01-05T12:10:00Z"),
      roomId: null,
    });
    expect(overbookingRequestOf({ ...typed, roomId: room3 }).data).toMatchObject({
      roomId: room3,
    });
  });

  it("needs a date and a time", () => {
    expect(refusedPaths(overbookingRequestOf({ ...typed, date: "" }))).toEqual(["start"]);
    expect(refusedPaths(overbookingRequestOf({ ...typed, time: "" }))).toEqual(["start"]);
  });

  it("refuses 25:00 rather than rolling it into the next day", () => {
    expect(refusedPaths(overbookingRequestOf({ ...typed, time: "25:00" }))).toEqual(["start"]);
  });

  it("refuses a time or a date that is half typed or names none, rather than booking another time", () => {
    for (const time of ["10:", "10:3", "23:75"]) {
      expect(refusedPaths(overbookingRequestOf({ ...typed, time }))).toEqual(["start"]);
    }
    for (const date of ["05/01/20", "31/02/2099"]) {
      expect(refusedPaths(overbookingRequestOf({ ...typed, date }))).toEqual(["start"]);
    }
  });
});

describe("what a reschedule form moves", () => {
  const appointmentId = uuid(6);

  it("moves the appointment to the start picked, for the duration typed", () => {
    expect(
      rescheduleRequestOf(
        { durationMinutes: "45", freeFrom: "2099-01-05", start: nine },
        appointmentId,
      ).data,
    ).toEqual({
      appointmentId,
      start: nine.start,
      durationMinutes: 45,
      overbooking: false,
      roomId: null,
    });
  });

  it("refuses a missing start and a duration outside 1 to 720 minutes", () => {
    expect(
      refusedPaths(
        rescheduleRequestOf(
          { durationMinutes: "", freeFrom: "2099-01-05", start: null },
          appointmentId,
        ),
      ),
    ).toEqual(["start", "durationMinutes"]);
    for (const durationMinutes of ["0", "721"]) {
      expect(
        refusedPaths(
          rescheduleRequestOf(
            { durationMinutes, freeFrom: "2099-01-05", start: nine },
            appointmentId,
          ),
        ),
      ).toEqual(["durationMinutes"]);
    }
  });
});

describe("the week of free times a picker asks for", () => {
  const asked = { practitionerId: juan, durationMinutes: "40", week: "2099-01-05" };

  it("asks Monday to Sunday once there is a practitioner and a valid duration", () => {
    expect(freeWeekQueryOf(asked)).toEqual({
      practitionerId: juan,
      firstDate: "2099-01-05",
      lastDate: "2099-01-11",
      durationMinutes: 40,
      appointmentId: undefined,
    });
    expect(freeWeekQueryOf({ ...asked, practitionerId: "" })).toBeNull();
    for (const durationMinutes of ["", "0", "721", "4.5"]) {
      expect(freeWeekQueryOf({ ...asked, durationMinutes })).toBeNull();
    }
  });

  it("names the appointment being rescheduled", () => {
    expect(freeWeekQueryOf({ ...asked, appointmentId: "appointment-1" })).toMatchObject({
      appointmentId: "appointment-1",
    });
  });
});

describe("the days of a week of free times", () => {
  const startAt = (instant: string) => ({ start: new Date(instant), roomName: "Consultorio 1" });
  const early = new Date("2099-01-01T12:00:00Z");
  const datesOf = (days: { date: string }[]) => days.map((one) => one.date);

  it("shows the working week, and a weekend day only when it has free times", () => {
    const monday = startAt("2099-01-05T12:00:00Z");
    const saturday = startAt("2099-01-10T12:00:00Z");

    expect(datesOf(freeWeekOf("2099-01-05", [monday], +early))).toEqual([
      "2099-01-05",
      "2099-01-06",
      "2099-01-07",
      "2099-01-08",
      "2099-01-09",
    ]);
    expect(datesOf(freeWeekOf("2099-01-05", [monday, saturday], +early)).at(-1)).toBe("2099-01-10");
  });

  it("drops the times already gone, and tells a past day from a full one", () => {
    // Tuesday 09:30 in Buenos Aires.
    const now = new Date("2099-01-06T12:30:00Z");
    const [monday, tuesday, wednesday] = freeWeekOf(
      "2099-01-05",
      [
        startAt("2099-01-05T12:00:00Z"),
        startAt("2099-01-06T12:00:00Z"),
        startAt("2099-01-06T13:00:00Z"),
      ],
      +now,
    );

    expect(monday).toMatchObject({ past: true, starts: [] });
    expect(tuesday?.past).toBe(false);
    expect(tuesday?.starts.map((one) => one.time)).toEqual(["10:00"]);
    expect(wednesday).toMatchObject({ past: false, starts: [] });
  });
});

describe("where the week of free times opens", () => {
  const free = { start: new Date("2099-01-06T12:00:00Z"), roomName: "Consultorio 1" };
  // Tuesday, January 6, 2099 at 08:00 in Córdoba.
  const now = +new Date("2099-01-06T11:00:00Z");

  it("opens on the week of the date asked for, never before this one", () => {
    expect(firstFreeWeek("2099-01-14", now)).toBe("2099-01-12");
    expect(firstFreeWeek("2098-12-30", now)).toBe("2099-01-05");
  });

  it("shows the day asked for while it has free times, and the first that has any otherwise", () => {
    const later = { ...free, start: new Date("2099-01-08T12:00:00Z") };
    const days = freeWeekOf("2099-01-05", [free, later], now);
    expect(shownFreeDay(days, [null, "2099-01-08"])?.date).toBe("2099-01-08");
    expect(shownFreeDay(days, ["2099-01-07", "2099-01-08"])?.date).toBe("2099-01-08");
    expect(shownFreeDay(days, ["2099-01-07", null])?.date).toBe("2099-01-06");
    expect(shownFreeDay(freeWeekOf("2099-01-05", [], now), [null])).toBeUndefined();
  });
});

describe("the month of working time an overbooking reads", () => {
  it("is the typed date's, and today's while it is half typed", () => {
    const query = { practitionerId: juan, firstDate: "2099-02-01", lastDate: "2099-03-03" };
    expect(workingMonthQueryOf(juan, "2099-02-14", "2099-01-05")).toEqual(query);
    expect(workingMonthQueryOf(juan, "14/0", "2099-02-05")).toEqual(query);
  });

  it("waits for a practitioner", () => {
    expect(workingMonthQueryOf("", "2099-02-14", "2099-01-05")).toBeNull();
  });
});

describe("the booking's steps", () => {
  const everything = { patient: true, practitioner: true, time: true };

  it("asks only for what is not known yet, and always confirms", () => {
    expect(bookingSteps(everything)).toEqual([
      "patient",
      "practitioner",
      "medicalService",
      "when",
      "confirm",
    ]);
    expect(bookingSteps({ patient: false, practitioner: false, time: false })).toEqual([
      "medicalService",
      "confirm",
    ]);
  });

  it("stops a step at its first field without an answer", () => {
    const empty = initialBookingValues(null, [], "2099-01-05");
    expect(unansweredField("patient", empty)).toBe("patient");
    expect(unansweredField("practitioner", empty)).toBe("practitionerId");
    expect(unansweredField("medicalService", empty)).toBe("medicalServiceId");
    expect(unansweredField("medicalService", { ...empty, medicalServiceId: consulta.id })).toBe(
      "durationMinutes",
    );
    expect(unansweredField("medicalService", { ...ready, durationMinutes: "721" })).toBe(
      "durationMinutes",
    );
    expect(unansweredField("when", empty)).toBe("start");
    expect(unansweredField("medicalService", ready)).toBeNull();
    expect(unansweredField("confirm", empty)).toBeNull();
  });

  it("asks the time unless a clicked cell still fixes it, and always an overbooking's", () => {
    const cell = { ...nine };
    const fromCell = initialBookingValues(cell, [juan], "2099-01-05");
    expect(asksBookingTime(cell, fromCell, false)).toBe(false);
    expect(asksBookingTime(cell, { ...fromCell, start: null }, false)).toBe(true);
    expect(asksBookingTime(null, ready, false)).toBe(true);
    expect(asksBookingTime(cell, fromCell, true)).toBe(true);
  });

  it("folds an answered step, but never the current one or the confirmation", () => {
    const untimed = { ...ready, start: null };
    expect(stepStateOf("patient", "when", untimed, false)).toBe("answered");
    expect(stepStateOf("patient", "patient", untimed, false)).toBe("current");
    expect(stepStateOf("when", "patient", untimed, false)).toBe("ahead");
    expect(stepStateOf("confirm", "patient", ready, false)).toBe("ahead");
  });

  it("goes on to the next step without an answer, so an edited step does not ask the rest again", () => {
    const steps = bookingSteps(everything);
    expect(nextBookingStep(steps, ready, false)).toBe("confirm");
    expect(nextBookingStep(steps, { ...ready, start: null }, false)).toBe("when");
  });

  it("goes back to an answer cleared meanwhile before it confirms", () => {
    const steps = bookingSteps(everything);
    expect(nextBookingStep(steps, { ...ready, patient: null }, false)).toBe("patient");
  });

  it("asks again what the entry point knew once a refusal is about it", () => {
    const known = { patient: false, practitioner: false, time: false };
    const opened = { step: "confirm" as const, reopened: [] };
    const full = refusedAt(opened, "start");
    expect(full.step).toBe("when");
    expect(bookingSteps(known, full.reopened)).toEqual(["medicalService", "when", "confirm"]);
    const archived = refusedAt(full, "practitionerId");
    expect(archived.step).toBe("practitioner");
    expect(bookingSteps(known, archived.reopened)).toEqual([
      "practitioner",
      "medicalService",
      "when",
      "confirm",
    ]);
  });

  it("stays where it is for a refusal about no field", () => {
    const opened = { step: "confirm" as const, reopened: [] };
    expect(refusedAt(opened, "")).toBe(opened);
  });

  it("asks an overbooking its typed time, whatever free start it opened from", () => {
    const steps = bookingSteps(everything);
    const untimed = { ...ready, time: "" };
    expect(nextBookingStep(steps, untimed, true)).toBe("when");
    expect(nextBookingStep(steps, ready, true)).toBe("confirm");
  });

  it("sends a refused field back to the step that asks it", () => {
    expect(stepOfField("patient")).toBe("patient");
    expect(stepOfField("practitionerId")).toBe("practitioner");
    expect(stepOfField("durationMinutes")).toBe("medicalService");
    for (const field of ["start", "date", "time", "roomId"]) {
      expect(stepOfField(field)).toBe("when");
    }
    expect(stepOfField("receptionNote")).toBe("confirm");
  });
});

describe("an overbooking's typed time, against the practitioner's working time", () => {
  const room1 = uuid(7);
  // Mondays 09:00 to 13:00; away the 12th from 10:00 to 11:00 and the whole 19th; closed the 20th.
  const working: WorkingTime = {
    schedules: [
      {
        officeId: uuid(8),
        roomId: room1,
        weekdays: [1],
        startTime: "09:00:00",
        endTime: "13:00:00",
        firstDate: "2099-01-01",
        lastDate: null,
      },
    ],
    timeOff: [
      { start: new Date("2099-01-12T13:00Z"), end: new Date("2099-01-12T14:00Z") },
      { start: new Date("2099-01-19T03:00Z"), end: new Date("2099-01-20T03:00Z") },
    ],
    closures: [{ start: new Date("2099-01-20T03:00Z"), end: new Date("2099-01-21T03:00Z") }],
  };
  const now = +new Date("2099-01-05T12:00:00Z");
  const at = (date: string, time: string, roomId = "") => ({
    ...ready,
    start: null,
    date,
    time,
    roomId,
  });

  it("takes a time inside the hours, in their room", () => {
    expect(overbookingProblem(at("2099-01-05", "09:10"), working, now)).toBeNull();
    expect(typedRoomId(at("2099-01-05", "09:10"), working)).toBe(room1);
  });

  it("takes the room picked over its hours' one, and none while the hours load", () => {
    expect(overbookingRoomId(at("2099-01-05", "09:10"), working)).toBe(room1);
    expect(overbookingRoomId(at("2099-01-05", "09:10", room3), working)).toBe(room3);
    expect(overbookingRoomId(at("2099-01-05", "09:10"), undefined)).toBeNull();
  });

  it("asks for a room outside the hours, and takes the time once one is picked", () => {
    const outside = { field: "roomId", reason: "roomRequired" };
    expect(overbookingProblem(at("2099-01-05", "17:00"), working, now)).toEqual(outside);
    // 12:40 plus 40 minutes runs past 13:00.
    expect(overbookingProblem(at("2099-01-05", "12:40"), working, now)).toEqual(outside);
    expect(overbookingProblem(at("2099-01-07", "10:00"), working, now)).toEqual(outside);
    expect(overbookingProblem(at("2099-01-07", "10:00", room3), working, now)).toBeNull();
  });

  it("refuses a time off or a closure, even with a room picked", () => {
    expect(overbookingProblem(at("2099-01-12", "10:30", room3), working, now)).toEqual({
      field: "time",
      reason: "timeOff",
    });
    expect(overbookingProblem(at("2099-01-20", "10:30", room3), working, now)).toEqual({
      field: "time",
      reason: "closed",
    });
  });

  it("refuses a time already gone, before the working time has loaded too", () => {
    expect(overbookingProblem(at("2099-01-05", "08:59"), undefined, now)).toEqual({
      field: "time",
      reason: "past",
    });
    expect(overbookingProblem(at("2099-01-05", "09:00"), undefined, now)).toBeNull();
  });

  it("stops at a date or a time missing or half typed", () => {
    expect(overbookingProblem(at("", "10:00"), working, now)).toEqual({
      field: "date",
      reason: "untyped",
    });
    for (const time of ["", "10:", "25:00"]) {
      expect(overbookingProblem(at("2099-01-05", time), working, now)).toEqual({
        field: "time",
        reason: "untyped",
      });
    }
  });

  it("blocks a day only when a time off or a closure takes all of it", () => {
    expect(dayBlock(working, "2099-01-05")).toBeNull();
    expect(dayBlock(working, "2099-01-12")).toBeNull();
    expect(dayBlock(working, "2099-01-19")).toBe("timeOff");
    expect(dayBlock(working, "2099-01-20")).toBe("closed");
  });

  it("reads a day's hours in order, and none on a day without a schedule", () => {
    const [morning] = working.schedules;
    const split = {
      ...working,
      schedules: [{ ...morning!, startTime: "15:00:00", endTime: "19:00:00" }, morning!],
    };
    expect(hoursOn(split, "2099-01-05")).toEqual([
      { start: "09:00", end: "13:00" },
      { start: "15:00", end: "19:00" },
    ]);
    expect(hoursOn(working, "2099-01-07")).toEqual([]);
  });
});
