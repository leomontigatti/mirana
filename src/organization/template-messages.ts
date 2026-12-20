import { and, desc, eq, gt, sql } from "drizzle-orm";
import type { SQLWrapper } from "drizzle-orm";

import type { AppointmentStatus } from "#/lib/appointments.ts";
import { present } from "#/lib/present.ts";
import { attendedTimings, bookingTimings, timingDueAt, timingOf } from "#/lib/template-timing.ts";
import type { TimingKind } from "#/lib/template-timing.ts";

import { inList } from "#/organization/database.ts";
import type { Writer } from "#/organization/database.ts";
import { appointment, patient } from "#/organization/schema.ts";
import {
  medicalServiceTemplate,
  outboxMessage,
  template,
  whatsappTemplate,
} from "#/organization/whatsapp-schema.ts";
import { whatsappOn } from "#/organization/whatsapp-switch.ts";

// The messages of the organization's own templates (docs/domain/messages.md
// § The organization's templates): queued in the transaction that books,
// moves, attends or changes an appointment, each for its template's timing,
// and rebuilt when a template's timing or approval, or a medical service's
// picks, change. A template sends nothing until Meta has approved one of its
// versions; one paused or moved to marketing since still queues, and its
// messages wait (§ When Meta limits the number).

/** Statuses an appointment is still told about before it: it has not started or been cancelled. */
export const upcomingStatuses: readonly AppointmentStatus[] = ["booked", "confirmed"];

/**
 * Templates Meta approved a version of at least once: a paused or disabled
 * version was approved first. One approved on another Business account than
 * the number's still queues, and its messages wait for this account's
 * approval (#618).
 */
function liveTemplateIds(tx: Writer) {
  return tx
    .select({ id: whatsappTemplate.templateId })
    .from(whatsappTemplate)
    .where(inList(whatsappTemplate.status, ["approved", "paused", "disabled"]));
}

/** The templates of `kinds` the medical service `medicalServiceId` picks that queue now. */
function pickedTemplates(
  tx: Writer,
  medicalServiceId: string,
  kinds: readonly TimingKind[],
  only?: string[],
) {
  return tx
    .select({ id: template.id, timing: template.timing, timingHours: template.timingHours })
    .from(medicalServiceTemplate)
    .innerJoin(template, eq(template.id, medicalServiceTemplate.templateId))
    .where(
      and(
        eq(medicalServiceTemplate.medicalServiceId, medicalServiceId),
        inList(template.timing, [...kinds]),
        inList(template.id, liveTemplateIds(tx)),
        only ? inList(template.id, only) : undefined,
      ),
    )
    .all();
}

/** The appointment `appointmentId` with what queueing reads: its times, status, service and consent. */
function readAppointment(tx: Writer, appointmentId: string) {
  return tx
    .select({
      id: appointment.id,
      status: appointment.status,
      startsAt: appointment.startsAt,
      endsAt: appointment.endsAt,
      medicalServiceId: appointment.medicalServiceId,
      whatsappConsent: patient.whatsappConsent,
    })
    .from(appointment)
    .innerJoin(patient, eq(patient.id, appointment.patientId))
    .where(eq(appointment.id, appointmentId))
    .get();
}

type Appointment = NonNullable<ReturnType<typeof readAppointment>>;

/**
 * The messages of `kinds` the appointment's medical service picks, each for
 * its time: one before the appointment whose time has passed is skipped, not
 * sent late. With `only`, only those templates. None while the deployment has
 * WhatsApp off.
 */
function timedMessages(
  tx: Writer,
  booked: Appointment,
  kinds: readonly TimingKind[],
  only?: string[],
) {
  if (!booked.whatsappConsent || !whatsappOn()) {
    return [];
  }
  const now = Date.now();
  return pickedTemplates(tx, booked.medicalServiceId, kinds, only).flatMap((picked) => {
    const timing = timingOf(picked);
    if (!timing) {
      return [];
    }
    const dueAt = timingDueAt(timing, booked, now);
    // Only what goes before the appointment is skipped once past; the rest is about a visit that took place.
    return timing.when === "before" && dueAt < now
      ? []
      : [
          {
            kind: "timed" as const,
            appointmentId: booked.id,
            templateId: picked.id,
            timing: timing.when,
            dueAt,
          },
        ];
  });
}

/** Queues the messages `timedMessages` lists. */
function queueTimed(
  tx: Writer,
  booked: Appointment,
  kinds: readonly TimingKind[],
  only?: string[],
) {
  // A row per insert, as `notify` inserts: the object's SQLite binds at most 100 parameters a query.
  for (const row of timedMessages(tx, booked, kinds, only)) {
    tx.insert(outboxMessage).values(row).run();
  }
}

/**
 * Queues the messages on and after the attendance of `attended`, each template's
 * at most once: none for one already sent, and for one dropped earlier, its
 * latest message again, attempts kept, so one still going to Meta when
 * attended was undone is the one that ends sent. One that failed every attempt
 * gets a new message.
 */
function queueAttended(tx: Writer, attended: Appointment) {
  for (const row of timedMessages(tx, attended, attendedTimings)) {
    const earlier = tx
      .select({ id: outboxMessage.id, state: outboxMessage.state })
      .from(outboxMessage)
      .where(
        and(
          eq(outboxMessage.appointmentId, attended.id),
          eq(outboxMessage.templateId, row.templateId),
          inList(outboxMessage.timing, [...attendedTimings]),
        ),
      )
      .orderBy(desc(outboxMessage.createdAt), desc(sql`${outboxMessage}.rowid`))
      .all();
    if (earlier.some((one) => one.state === "sent")) {
      continue;
    }
    const again = earlier.find((one) => one.state !== "failed");
    if (!again) {
      tx.insert(outboxMessage).values(row).run();
      continue;
    }
    tx.update(outboxMessage)
      .set({
        state: "queued",
        dueAt: row.dueAt,
        timing: row.timing,
        dropReason: null,
      })
      .where(eq(outboxMessage.id, again.id))
      .run();
  }
}

/** Drops the queued messages of `appointmentId` queued for the timings `kinds`. */
function dropQueued(tx: Writer, appointmentId: string, kinds: readonly TimingKind[]) {
  tx.update(outboxMessage)
    .set({ state: "dropped", dropReason: "appointmentChanged" })
    .where(
      and(
        eq(outboxMessage.appointmentId, appointmentId),
        eq(outboxMessage.state, "queued"),
        inList(outboxMessage.timing, [...kinds]),
      ),
    )
    .run();
}

/**
 * Queues what the booking of `appointmentId` sends: at once, and before the
 * appointment; only the latter for one booked `inConversation`.
 */
export function queueOnBooking(
  tx: Writer,
  appointmentId: string,
  { inConversation }: { inConversation: boolean },
) {
  const booked = readAppointment(tx, appointmentId);
  if (booked && upcomingStatuses.includes(booked.status)) {
    queueTimed(tx, booked, inConversation ? ["before"] : bookingTimings);
  }
}

/**
 * Drops the queued messages timed before the appointment `appointmentId` and,
 * while it is booked or confirmed, queues them for its time now: in the
 * transaction that moved or reinstated it, or turned its patient's consent
 * back on.
 */
export function requeueBefore(tx: Writer, appointmentId: string) {
  dropQueued(tx, appointmentId, ["before"]);
  const booked = readAppointment(tx, appointmentId);
  if (booked && upcomingStatuses.includes(booked.status)) {
    queueTimed(tx, booked, ["before"]);
  }
}

/**
 * Requeues the messages of the appointment `placed` that a status change
 * affects: those before it when the change takes it out of the statuses that
 * get them, or back into them; those on and after its attendance when it
 * marks it attended, or undoes that.
 */
export function requeueOnStatus(
  tx: Writer,
  placed: { id: string; status: AppointmentStatus },
  nextStatus: AppointmentStatus,
) {
  if (upcomingStatuses.includes(placed.status) !== upcomingStatuses.includes(nextStatus)) {
    requeueBefore(tx, placed.id);
  }
  if (nextStatus === "attended" && placed.status !== "attended") {
    const attended = readAppointment(tx, placed.id);
    if (attended) {
      queueAttended(tx, attended);
    }
  }
  if (placed.status === "attended" && nextStatus !== "attended") {
    dropQueued(tx, placed.id, attendedTimings);
  }
}

/**
 * The booked and confirmed appointments still ahead, of `medicalServiceIds`.
 * A caller with no bound on them passes a subquery: the object's SQLite binds
 * at most 100 parameters a query.
 */
function upcomingOf(tx: Writer, medicalServiceIds: string[] | SQLWrapper) {
  return tx
    .select({ id: appointment.id })
    .from(appointment)
    .where(
      and(
        inList(appointment.medicalServiceId, medicalServiceIds),
        inList(appointment.status, upcomingStatuses),
        gt(appointment.startsAt, Date.now()),
      ),
    )
    .all()
    .map((row) => present(readAppointment(tx, row.id), "An appointment just selected is read"));
}

/**
 * Rebuilds the messages of template `templateId` still ahead for the booked
 * and confirmed appointments of every medical service that picks it: in the
 * transaction that changed its timing, or stored Meta's approval of it. A
 * message already due and waiting stays as it is, and its appointment gets
 * no second one.
 */
export function rebuildTemplate(tx: Writer, templateId: string) {
  const now = Date.now();
  const services = tx
    .select({ id: medicalServiceTemplate.medicalServiceId })
    .from(medicalServiceTemplate)
    .where(eq(medicalServiceTemplate.templateId, templateId));
  for (const booked of upcomingOf(tx, services)) {
    tx.update(outboxMessage)
      .set({ state: "dropped", dropReason: "appointmentChanged" })
      .where(
        and(
          eq(outboxMessage.appointmentId, booked.id),
          eq(outboxMessage.templateId, templateId),
          eq(outboxMessage.state, "queued"),
          gt(outboxMessage.dueAt, now),
        ),
      )
      .run();
    const waiting = tx
      .select({ id: outboxMessage.id })
      .from(outboxMessage)
      .where(
        and(
          eq(outboxMessage.appointmentId, booked.id),
          eq(outboxMessage.templateId, templateId),
          eq(outboxMessage.state, "queued"),
        ),
      )
      .get();
    if (!waiting) {
      queueTimed(tx, booked, ["before"], [templateId]);
    }
  }
}

/**
 * Applies a change to the templates the medical service `medicalServiceId`
 * picks: the messages of one it no longer picks drop, due ones included, for
 * every one of its appointments; one it now picks queues what is still ahead
 * of its booked and confirmed appointments.
 */
export function rebuildPicks(
  tx: Writer,
  medicalServiceId: string,
  change: { removed: string[]; added: string[] },
) {
  if (change.removed.length > 0) {
    const theirs = tx
      .select({ id: appointment.id })
      .from(appointment)
      .where(eq(appointment.medicalServiceId, medicalServiceId));
    tx.update(outboxMessage)
      .set({ state: "dropped", dropReason: "templateUnpicked" })
      .where(
        and(
          eq(outboxMessage.state, "queued"),
          inList(outboxMessage.appointmentId, theirs),
          inList(outboxMessage.templateId, change.removed),
        ),
      )
      .run();
  }
  if (change.added.length > 0) {
    for (const booked of upcomingOf(tx, [medicalServiceId])) {
      queueTimed(tx, booked, ["before"], change.added);
    }
  }
}
