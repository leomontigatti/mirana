import { and, eq, gte, isNull, lt, or } from "drizzle-orm";

import { readinessMet, requiredEventTemplates } from "#/lib/assistant-readiness.ts";
import type { AssistantReadiness, ReadinessStatus } from "#/lib/assistant-readiness.ts";
import { formatTime, practiceTimeZone } from "#/lib/dates.ts";
import { today } from "#/lib/schedules.ts";

import type { AssistantModel } from "#/organization/assistant-model.ts";
import { bookable, bookingWindowMs, offering } from "#/organization/booking-times.ts";
import { keepsRecords } from "#/organization/conversation-access.ts";
import type { Database, Writer } from "#/organization/database.ts";
import type { Job } from "#/organization/jobs.ts";
import {
  lastAssistantSetupReminder,
  remindAssistantSetup,
  resolveAssistantSetup,
} from "#/organization/notifications.ts";
import {
  medicalService,
  member,
  office,
  practitioner,
  room,
  schedule,
} from "#/organization/schema.ts";
import { approvedVersion } from "#/organization/whatsapp-templates.ts";
import { whatsappConnection } from "#/organization/whatsapp-number-schema.ts";
import { medicalServiceTemplate } from "#/organization/whatsapp-schema.ts";

// What the assistant can do and what blocks the rest (`src/lib/assistant-readiness.ts`):
// the checklist the WhatsApp settings show, and the notification that keeps it
// in front of the admins from when a number is connected with something
// missing until nothing is, reminded each day (docs/domain/messages.md § To staff).

/** How long after it was last put in front of the admins the notification comes back. */
const reminderMs = 24 * 60 * 60_000;

/** The model's part of the check: whether it has its key. */
type ModelSetting = Pick<AssistantModel, "missingSetting">;

function statusOf(met: boolean): ReadinessStatus {
  return met ? "ok" : "fail";
}

function numberConnected(writer: Writer) {
  const row = writer.select({ state: whatsappConnection.state }).from(whatsappConnection).get();
  return row?.state === "connected";
}

/** `fail` with no active practitioner who keeps clinical records, `warn` with no contact picked. */
function handoffStatus(writer: Writer): ReadinessStatus {
  const active = writer
    .select({ handoffContact: member.handoffContact, keeps: keepsRecords.mapWith(Boolean) })
    .from(member)
    .leftJoin(practitioner, eq(practitioner.memberId, member.userId))
    .where(eq(member.active, true))
    .all();
  if (!active.some((row) => row.keeps)) {
    return "fail";
  }
  return active.some((row) => row.handoffContact) ? "ok" : "warn";
}

/**
 * The practitioners with a schedule the assistant can offer times from at
 * `now`: one running within the booking window, in a room and office still
 * active, as free times need.
 */
function practitionersWithSchedules(writer: Writer, now: number) {
  const day = today(practiceTimeZone, new Date(now));
  const end = new Date(now + bookingWindowMs);
  const endDay = today(practiceTimeZone, end);
  return new Set(
    writer
      .selectDistinct({ id: schedule.practitionerId })
      .from(schedule)
      .innerJoin(room, eq(room.id, schedule.roomId))
      .innerJoin(office, eq(office.id, room.officeId))
      .where(
        and(
          eq(room.active, true),
          eq(office.active, true),
          // On the window's last day, only a schedule that opens before it closes.
          or(
            lt(schedule.firstDate, endDay),
            and(
              eq(schedule.firstDate, endDay),
              lt(schedule.startTime, formatTime(end, practiceTimeZone)),
            ),
          ),
          or(isNull(schedule.lastDate), gte(schedule.lastDate, day)),
        ),
      )
      .all()
      .map((row) => row.id),
  );
}

function bookingReadiness(database: Database, now: number): AssistantReadiness["booking"] {
  const scheduled = practitionersWithSchedules(database, now);
  const offered = offering(database, undefined).filter(bookable);
  const ready = offered.filter((row) => scheduled.has(row.practitionerId));
  const services = ready.length;
  const practitioners = new Set(ready.map((row) => row.practitionerId)).size;
  if (services === 0) {
    return { status: "fail", services, practitioners };
  }
  return { status: ready.length === offered.length ? "ok" : "warn", services, practitioners };
}

/** `fail` while an event template the outbox sends waits for approval, `warn` while one an active medical service picks does. */
function templatesStatus(writer: Writer): ReadinessStatus {
  const approved = (templateId: string) => approvedVersion(writer, templateId) !== null;
  if (!requiredEventTemplates.every(approved)) {
    return "fail";
  }
  const picked = writer
    .selectDistinct({ templateId: medicalServiceTemplate.templateId })
    .from(medicalServiceTemplate)
    .innerJoin(medicalService, eq(medicalService.id, medicalServiceTemplate.medicalServiceId))
    .where(eq(medicalService.active, true))
    .all();
  return picked.every((row) => approved(row.templateId)) ? "ok" : "warn";
}

/** Each requirement of the assistant, checked from the organization's data at `now`. */
export function assistantReadiness(
  database: Database,
  model: ModelSetting,
  now = Date.now(),
): AssistantReadiness {
  return {
    number: statusOf(numberConnected(database)),
    model: statusOf(model.missingSetting() === null),
    handoff: handoffStatus(database),
    booking: bookingReadiness(database, now),
    templates: templatesStatus(database),
  };
}

/**
 * A number was just connected: when the assistant still misses something,
 * every active admin is told. A notification an earlier connection left
 * unresolved comes back unread instead of a second one.
 */
export function remindAssistantSetupOnConnect(database: Database, model: ModelSetting) {
  if (readinessMet(assistantReadiness(database, model))) {
    return;
  }
  database.transaction((tx) => remindAssistantSetup(tx));
}

/**
 * The daily reminder: a day after the notification was last put in front of
 * the admins, it comes back unread while something is still missing, and is
 * resolved once nothing is, or once no number is connected.
 */
export const assistantSetupJob: Job = {
  name: "assistant setup",
  nextDue: (database) => {
    const last = lastAssistantSetupReminder(database);
    return last === null ? null : last + reminderMs;
  },
  run: (database, services) => {
    const last = lastAssistantSetupReminder(database);
    if (last === null || last + reminderMs > Date.now()) {
      return;
    }
    const readiness = assistantReadiness(database, services.assistant);
    database.transaction((tx) => {
      if (readiness.number !== "ok" || readinessMet(readiness)) {
        resolveAssistantSetup(tx);
      } else {
        remindAssistantSetup(tx);
      }
    });
  },
};
