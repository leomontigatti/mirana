import { env, runInDurableObject } from "cloudflare:test";
import { eq, sql } from "drizzle-orm";

import type { Role } from "#/lib/access.ts";
import type { BookingInput, OverbookingInput, WarningConfirmation } from "#/lib/appointments.ts";
import type { ScheduleInput } from "#/lib/schedules.ts";
import type { Timing } from "#/lib/template-timing.ts";
import { splitPhone } from "#/lib/phones.ts";
import type { AffectsAppointments, Notice } from "#/lib/time-ranges.ts";

import { openDatabase } from "#/organization/database.ts";
import type { Database } from "#/organization/database.ts";
import type { Organization } from "#/organization/organization.ts";
import { auditLog, member } from "#/organization/schema.ts";
import { modelUsage, transcriptionUsage } from "#/organization/assistant-usage-schema.ts";
import {
  fakeMeta,
  freshMetaId,
  metaBusinessAccountId,
  metaPhoneNumberId,
} from "#/organization/fake-meta.test-support.ts";
import { proposal } from "#/organization/whatsapp-schema.ts";
import { whatsappConnection } from "#/organization/whatsapp-number-schema.ts";
import type { WorkerEnv } from "#/server/caller.ts";

// Fixtures for the organization object's tests (`*.workers.test.ts`): a fresh
// object per call, set up with its first admin, and members by role.

const bindings: WorkerEnv = env;

export type OrganizationStub = DurableObjectStub<Organization>;

/** A new organization's object, never used by another test. */
export function freshOrganization() {
  const organizationId = `test-${crypto.randomUUID()}`;
  return {
    organizationId,
    organization: bindings.ORGANIZATION.get(bindings.ORGANIZATION.idFromName(organizationId)),
  };
}

export const adminCaller = { userId: "user-admin" };

/**
 * The instant at UTC `time` on `date`, a Monday by default: the booking
 * world's office is in Buenos Aires (UTC-3), so "12:00" is 09:00 there.
 */
export function at(time: string, date = "2099-01-05") {
  return new Date(`${date}T${time}:00Z`);
}

/** The result of a call that must succeed; throws with the refusal otherwise. */
export function expectOk<T extends { ok: boolean }>(result: T): Extract<T, { ok: true }> {
  if (!result.ok) {
    throw new Error(`refused: ${JSON.stringify(result)}`);
  }
  return result as Extract<T, { ok: true }>;
}

/**
 * Saves a time off or a closure the way its form does: as is, then, when the
 * save asks about the appointments it sends to the "to reschedule" list, again
 * with `tellPatients` and the count it asked about.
 */
export async function answeringNotice<
  Save extends (notice: Notice) => PromiseLike<{ ok: boolean }>,
>(tellPatients: boolean, save: Save): Promise<Awaited<ReturnType<Save>>> {
  type T = Awaited<ReturnType<Save>>;
  const first = (await save({})) as T;
  const asked = first as Partial<AffectsAppointments>;
  if (first.ok || asked.reason !== "affectsAppointments") {
    return first;
  }
  return (await save({ tellPatients, affected: asked.affected })) as T;
}

/**
 * A fresh organization, set up with its office, "Sede Centro", and
 * `adminCaller` as its first admin, its number connected: the fake Meta's
 * test number, which the fake channel sends from (`fake-channel.test-support.ts`).
 */
export async function setUpTestOrganization() {
  const fresh = freshOrganization();
  const setUp = await fresh.organization.setUp({
    organizationId: fresh.organizationId,
    name: "Consultorios Prueba",
    office: { name: "Sede Centro", address: "Av. Colón 100" },
    admin: { userId: adminCaller.userId, name: "Ana Admin", email: "ana@example.com" },
  });
  if (!setUp.ok) {
    throw new Error(`setUp refused: ${setUp.reason}`);
  }
  await inStorage(fresh.organization, (database) =>
    database
      .insert(whatsappConnection)
      .values({
        id: 1,
        businessAccountId: metaBusinessAccountId,
        phoneNumberId: metaPhoneNumberId,
        displayNumber: "+54 9 351 555-0199",
        messagingLimit: "TIER_250",
        state: "connected",
        connectedBy: adminCaller.userId,
      })
      .run(),
  );
  return fresh;
}

/** Adds a member with `roles`, as the first admin, and returns them as a caller. */
export async function addMember(organization: OrganizationStub, roles: Role[]) {
  const userId = `user-${crypto.randomUUID()}`;
  const added = await organization.addMember(adminCaller, {
    userId,
    name: `Miembro ${roles.join(" ")}`,
    email: `${userId}@example.com`,
    roles,
  });
  if (!added.ok) {
    throw new Error(`addMember refused: ${added.reason}`);
  }
  return { userId };
}

/**
 * An admin the object refuses for its state: one who must still replace the
 * starting password, or one deactivated.
 */
export async function addRefusedAdmin(
  organization: OrganizationStub,
  state: "mustChangePassword" | "deactivated",
) {
  const admin = await addMember(organization, ["admin"]);
  await inStorage(organization, (database) =>
    database
      .update(member)
      .set(state === "deactivated" ? { active: false } : { mustChangePassword: true })
      .where(eq(member.userId, admin.userId))
      .run(),
  );
  return admin;
}

/**
 * Adds a member named `name` with `roles`, as the first admin, and returns
 * them as a caller, with their practitioner id when they hold the role.
 */
export async function addStaff(
  organization: OrganizationStub,
  name: string,
  roles: Role[] = ["practitioner"],
) {
  const userId = `user-${crypto.randomUUID()}`;
  const added = await organization.addMember(adminCaller, {
    userId,
    name,
    email: `${userId}@example.com`,
    roles,
  });
  if (!added.ok) {
    throw new Error(`addMember refused: ${added.reason}`);
  }
  const listed = await organization.listSchedulePractitioners(adminCaller);
  const practitionerId = listed.ok
    ? listed.practitioners.find((row) => row.displayName === name)?.id
    : undefined;
  return { caller: { userId }, practitionerId: practitionerId ?? "" };
}

/** The office the organization's setup created, "Sede Centro". */
export async function theOffice(organization: OrganizationStub) {
  const listed = await organization.listOffices(adminCaller);
  const [office] = listed.ok ? listed.offices : [];
  if (!office) {
    throw new Error("the organization has no office");
  }
  return office;
}

/** Adds a room to `officeId`, as the first admin. */
export async function addRoom(organization: OrganizationStub, officeId: string, name: string) {
  const created = await organization.createRoom(adminCaller, { officeId, name });
  if (!created.ok) {
    throw new Error(`createRoom refused: ${created.reason}`);
  }
  return created.room;
}

/**
 * An organization ready for booking: "Sede Centro" in Buenos Aires (UTC-3)
 * with "Consultorio 1" and "Consultorio 2", the practitioners "Juan Gómez" and
 * "Lucía Díaz", and "Rita Paz" at reception. Schedules default to Mondays from
 * 09:00 to 11:00 in "Consultorio 1" from 2099-01-05, a Monday.
 */
export async function setUpBookingWorld() {
  const { organization } = await setUpTestOrganization();
  const office = await theOffice(organization);
  const room = await addRoom(organization, office.id, "Consultorio 1");
  const otherRoom = await addRoom(organization, office.id, "Consultorio 2");
  const juan = await addStaff(organization, "Juan Gómez");
  const lucia = await addStaff(organization, "Lucía Díaz");
  const receptionist = (await addStaff(organization, "Rita Paz", ["receptionist"])).caller;

  async function addSchedule(input: Partial<ScheduleInput> & { practitionerId: string }) {
    const result = await organization.createSchedule(adminCaller, {
      roomId: room.id,
      weekdays: [1],
      startTime: "09:00",
      endTime: "11:00",
      firstDate: "2099-01-05",
      lastDate: null,
      ...input,
    });
    if (!result.ok) {
      throw new Error(`createSchedule refused: ${result.reason}`);
    }
    return result.schedule;
  }

  async function addMedicalService(practitionerId: string, durationMinutes = 30) {
    const result = await organization.createMedicalService(adminCaller, {
      practitionerId,
      name: "Consulta",
      durationMinutes,
    });
    if (!result.ok) {
      throw new Error(`createMedicalService refused: ${result.reason}`);
    }
    return result.medicalService;
  }

  /** Registers `firstName` Paz at `phone`, as the first admin, with Juan as first editor. */
  async function addPatient(firstName: string, phone: string) {
    const result = await organization.registerPatient(adminCaller, {
      firstName,
      lastName: "Paz",
      phone: splitPhone(phone),
      editorId: juan.caller.userId,
    });
    if (!result.ok) {
      throw new Error(`registerPatient refused: ${result.reason}`);
    }
    return result.patient;
  }

  /**
   * Registers `count` more patients reached at `phone`, past the duplicate check,
   * and returns their ids: enough of them binds more ids than one statement takes.
   */
  async function addPatientsSharing(phone: string, count: number) {
    const ids: string[] = [];
    for (let added = 0; added < count; added++) {
      const registered = expectOk(
        await organization.registerPatient(adminCaller, {
          firstName: `Paciente ${added}`,
          lastName: "Paz",
          phone: splitPhone(phone),
          confirmDuplicates: true,
          editorId: juan.caller.userId,
        }),
      );
      ids.push(registered.patient.id);
    }
    return ids;
  }

  /** Books `input`, as reception unless `caller` is given; throws on a refusal. */
  async function book(input: BookingInput & WarningConfirmation, caller = receptionist) {
    const result = await organization.bookAppointment(caller, input);
    if (!result.ok) {
      throw new Error(`bookAppointment refused: ${result.reason}`);
    }
    return result.appointment;
  }

  /** Books the overbooking `input`, as reception unless `caller` is given; throws on a refusal. */
  async function overbook(input: OverbookingInput & WarningConfirmation, caller = receptionist) {
    const result = await organization.bookOverbooking(caller, input);
    if (!result.ok) {
      throw new Error(`bookOverbooking refused: ${result.reason}`);
    }
    return result.appointment;
  }

  /** Makes `templateIds` the templates the medical service `medicalServiceId` sends. */
  async function pickTemplates(medicalServiceId: string, templateIds: string[]) {
    let service;
    for (const { practitionerId } of [juan, lucia]) {
      const listed = await organization.listMedicalServices(adminCaller, {
        practitionerId,
        includeInactive: true,
      });
      service ??= listed.ok
        ? listed.medicalServices.find((one) => one.id === medicalServiceId)
        : undefined;
    }
    if (!service) {
      throw new Error(`no medical service ${medicalServiceId}`);
    }
    const result = await organization.updateMedicalService(adminCaller, {
      medicalServiceId,
      name: service.name,
      durationMinutes: service.durationMinutes,
      rescheduleCutoffHours: service.rescheduleCutoffHours,
      whatsappBooking: service.whatsappBooking,
      templateIds,
    });
    if (!result.ok) {
      throw new Error(`updateMedicalService refused: ${result.reason}`);
    }
  }

  /** The appointment as the object shows it to `caller`, the first admin unless given; throws on a refusal. */
  async function appointmentOf(appointmentId: string, caller = adminCaller) {
    const result = await organization.getAppointment(caller, { appointmentId });
    if (!result.ok) {
      throw new Error(`getAppointment refused: ${result.reason}`);
    }
    return result.appointment;
  }

  return {
    organization,
    office,
    room,
    otherRoom,
    juan,
    lucia,
    receptionist,
    addSchedule,
    addMedicalService,
    pickTemplates,
    addPatient,
    addPatientsSharing,
    book,
    overbook,
    appointmentOf,
  };
}

/**
 * Calls the object's methods on its instance, not through the stub: for a
 * method expected to throw. A throw across RPC is logged inside the object as
 * an uncaught exception, which the Workers test runner fails the run on.
 */
export function inObject<T>(
  organization: OrganizationStub,
  work: (instance: Organization) => Promise<T>,
) {
  // Named, since the stub alone types the instance as RPC's branded type; it is the object itself.
  return runInDurableObject<Organization, T>(organization, work);
}

/** Runs `work` on the object's storage directly: for what no method reads or writes yet. */
export function inStorage<T>(organization: OrganizationStub, work: (database: Database) => T) {
  return runInDurableObject(organization, (_instance, state) => work(openDatabase(state.storage)));
}

/** The template the WhatsApp settings list by `match`, as the admin. */
async function listedTemplate(
  organization: OrganizationStub,
  match: (one: { id: string; name: string }) => boolean,
) {
  const settings = await organization.whatsappSettings(adminCaller);
  const found = settings.ok ? settings.templates.find(match) : undefined;
  if (!found) {
    throw new Error("no such template");
  }
  return found;
}

/** The id of the template named `name`, such as one of the drafts every organization starts with. */
export async function templateNamed(organization: OrganizationStub, name: string) {
  return (await listedTemplate(organization, (one) => one.name === name)).id;
}

/**
 * Submits `body` as the admin, as a new version of template `templateId`
 * (its draft when not given), keeping its name and timing unless
 * `timing` is given, and has Meta answer `status` at once with `metaId`.
 */
export async function submitTemplate(
  organization: OrganizationStub,
  templateId: string,
  options: { status: "APPROVED" | "PENDING"; metaId: string; body?: string; timing?: Timing },
) {
  const listed = await listedTemplate(organization, (one) => one.id === templateId);
  fakeMeta.answerNextWith(200, { id: options.metaId, status: options.status, category: "UTILITY" });
  const result = await organization.editTemplate(adminCaller, {
    templateId,
    body: options.body ?? listed.draft!,
    settings: listed.event ? null : { name: listed.name, timing: options.timing ?? listed.timing! },
  });
  if (!result.ok) {
    throw new Error(`editTemplate refused: ${result.reason}`);
  }
  fakeMeta.requests = [];
}

/**
 * Connects the organization's number again through Embedded Signup, as the
 * admin, under a WhatsApp Business account no other test uses, as Meta's
 * per-partner account model does on a reconnection (#618); returns its id.
 */
export async function connectAnotherAccount(organization: OrganizationStub) {
  const businessAccountId = freshMetaId();
  fakeMeta.signupNumber = { ...fakeMeta.signupNumber, businessAccountId };
  const connected = await organization.connectWhatsapp(adminCaller, {
    mode: "cloudApi",
    code: "signup-code",
    phoneNumberId: fakeMeta.signupNumber.phoneNumberId,
    businessAccountId,
  });
  if (!connected.ok) {
    throw new Error(`connectWhatsapp refused: ${connected.reason}`);
  }
  fakeMeta.requests = [];
  return businessAccountId;
}

/** The audit entries about `entityId`, oldest first, as the log keeps them. */
export function auditEntriesFor(organization: OrganizationStub, entityId: string) {
  return inStorage(organization, (database) =>
    database
      .select({
        action: auditLog.action,
        entityType: auditLog.entityType,
        userId: auditLog.userId,
        patientId: auditLog.patientId,
        before: auditLog.before,
        after: auditLog.after,
      })
      .from(auditLog)
      .where(eq(auditLog.entityId, entityId))
      // Insertion order: two entries can share a millisecond.
      .orderBy(sql`rowid`)
      .all(),
  );
}

/** What the object recorded of each run of the model, oldest first. */
export function recordedModelUsage(organization: OrganizationStub) {
  return inStorage(organization, (database) =>
    database
      .select({
        day: modelUsage.day,
        model: modelUsage.model,
        purpose: modelUsage.purpose,
        sandbox: modelUsage.sandbox,
        inputTokens: modelUsage.inputTokens,
        outputTokens: modelUsage.outputTokens,
        cacheReadTokens: modelUsage.cacheReadTokens,
        cacheWriteTokens: modelUsage.cacheWriteTokens,
      })
      .from(modelUsage)
      .orderBy(sql`rowid`)
      .all(),
  );
}

/** What the object recorded of each voice note transcribed, oldest first. */
export function recordedTranscriptions(organization: OrganizationStub) {
  return inStorage(organization, (database) =>
    database
      .select({
        day: transcriptionUsage.day,
        model: transcriptionUsage.model,
        sandbox: transcriptionUsage.sandbox,
        audioMs: transcriptionUsage.audioMs,
      })
      .from(transcriptionUsage)
      .orderBy(sql`rowid`)
      .all(),
  );
}

/** Every proposal stored. */
export function storedProposals(organization: OrganizationStub) {
  return inStorage(organization, (database) =>
    database
      .select({
        kind: proposal.kind,
        appointmentId: proposal.appointmentId,
        patientId: proposal.patientId,
        medicalServiceId: proposal.medicalServiceId,
        practitionerId: proposal.practitionerId,
        roomId: proposal.roomId,
        startsAt: proposal.startsAt,
        endsAt: proposal.endsAt,
        acceptedAt: proposal.acceptedAt,
      })
      .from(proposal)
      .all(),
  );
}

export { fakeAccounts } from "#/organization/accounts.test-support.ts";

export { fakeChannel } from "#/organization/fake-channel.test-support.ts";

export {
  fakeMeta,
  metaAccessToken,
  metaBusinessAccountId,
  metaBusinessToken,
  metaPhoneNumberId,
} from "#/organization/fake-meta.test-support.ts";

export {
  afterTheWait,
  patientReacts,
  patientSends,
  patientTaps,
  patientSpeaks,
  patientWrites,
  scriptedModel,
  scriptedTranscriber,
} from "#/organization/assistant-model.test-support.ts";
export type { ScriptedTurn } from "#/organization/assistant-model.test-support.ts";

export {
  acceptsProposal,
  offeredBookingSlot,
  proposesBooking,
} from "#/organization/assistant-booking.test-support.ts";
