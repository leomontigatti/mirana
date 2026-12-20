import { userWithPhone } from "#/lib/whatsapp-messages.ts";
import { practiceTimeZone } from "#/lib/dates.ts";
import { today } from "#/lib/schedules.ts";

import type { Organization } from "#/organization/organization.ts";
import { createCredentialUser } from "#/server/auth.ts";
import { devOrganizationId } from "#/server/caller.ts";
import type { WorkerEnv } from "#/server/caller.ts";

import { accepted } from "#/dev/accepted.ts";
import { fakeChannelNumber } from "#/dev/fake-channel.ts";
import { seedQaData } from "#/dev/qa-seed.ts";
import { qaPractitioner } from "#/dev/qa-world.ts";

import {
  devIncomingMessages,
  devMedicalService,
  devOffice,
  devOrganizationName,
  devPatients,
  devPassword,
  devPeople,
  devRoom,
  workingHours,
} from "#/dev/world.ts";

/**
 * Gives each member `pnpm dev` seeds a Better Auth user with their user id,
 * in the dev organization, who signs in with `devPassword`. A member who
 * already has one keeps it.
 */
export async function seedDevAccounts(env: WorkerEnv): Promise<void> {
  for (const person of [...Object.values(devPeople), qaPractitioner]) {
    await createCredentialUser(env, {
      id: person.userId,
      name: person.name,
      email: person.email,
      password: devPassword,
      organizationId: devOrganizationId,
    });
  }
}

/**
 * Connects the made-up number the fake channel signs up (WHATSAPP_FAKE_CHANNEL),
 * while none is: with the real channel, or none, signup refuses and the number
 * stays to connect.
 */
export async function connectDevNumber(organization: DurableObjectStub<Organization>) {
  const admin = { userId: devPeople.admin.userId };
  const settings = await organization.whatsappSettings(admin);
  if (settings.ok && settings.connection) {
    return;
  }
  await organization.connectWhatsapp(admin, {
    mode: "cloudApi",
    code: "dev-signup",
    phoneNumberId: fakeChannelNumber.phoneNumberId,
    businessAccountId: fakeChannelNumber.businessAccountId,
  });
}

/**
 * Fills a new dev organization's object with `src/dev/world.ts`, through the
 * object's own methods, so the seed obeys the rules a screen does; with `qa`,
 * which only `pnpm dev` passes, `src/dev/qa-world.ts` too. An object already
 * set up is left as it is: two first page loads at once seed it once.
 */
export async function seedDevOrganization(
  organization: DurableObjectStub<Organization>,
  organizationId: string,
  options: { qa: boolean } = { qa: false },
): Promise<void> {
  const setUp = await organization.setUp({
    organizationId,
    name: devOrganizationName,
    office: devOffice,
    admin: devPeople.admin,
  });
  if (!setUp.ok) {
    if (setUp.reason === "alreadySetUp") {
      return;
    }
    throw new Error(`dev seed: setUp refused (${setUp.reason})`);
  }
  const admin = { userId: devPeople.admin.userId };
  await connectDevNumber(organization);
  for (const role of ["receptionist", "practitioner"] as const) {
    accepted(
      `addMember ${role}`,
      await organization.addMember(admin, { ...devPeople[role], roles: [role] }),
    );
  }
  const [office] = accepted("listOffices", await organization.listOffices(admin)).offices;
  if (!office) {
    throw new Error("dev seed: setUp left no office");
  }
  const { room } = accepted(
    "createRoom",
    await organization.createRoom(admin, { ...devRoom, officeId: office.id }),
  );
  const [practitioner] = accepted(
    "listSchedulePractitioners",
    await organization.listSchedulePractitioners(admin),
  ).practitioners;
  if (!practitioner) {
    throw new Error("dev seed: no practitioner to give a medical service");
  }
  // The medical service sends every draft the migration gave the organization.
  const { templates } = accepted(
    "listMedicalServices",
    await organization.listMedicalServices(admin, {
      practitionerId: practitioner.id,
      includeInactive: false,
    }),
  );
  const { medicalService } = accepted(
    "createMedicalService",
    await organization.createMedicalService(admin, {
      ...devMedicalService,
      practitionerId: practitioner.id,
      templateIds: templates.map((one) => one.id),
    }),
  );
  const devPatientIds: string[] = [];
  for (const patient of devPatients) {
    const registered = accepted(
      `registerPatient ${patient.lastName}`,
      // The admin names the practitioner as each one's first editor.
      await organization.registerPatient(admin, {
        ...patient,
        editorId: devPeople.practitioner.userId,
      }),
    );
    devPatientIds.push(registered.patient.id);
  }
  accepted(
    "createSchedule",
    await organization.createSchedule(admin, {
      ...workingHours,
      practitionerId: practitioner.id,
      roomId: room.id,
      weekdays: [1, 2, 3, 4, 5, 6, 7],
      firstDate: today(practiceTimeZone),
      lastDate: null,
    }),
  );
  accepted(
    "storeWhatsappEvents",
    await organization.storeWhatsappEvents({
      messages: devIncomingMessages.map((message, index) => ({
        whatsappId: `wamid.dev-${index}`,
        from: userWithPhone(message.from),
        sentAt: Date.now() - message.minutesAgo * 60_000,
        type: "text",
        text: message.text,
        payload: "{}",
      })),
      statuses: [],
      templateStatuses: [],
      templateCategories: [],
      numberEvents: [],
    }),
  );
  // A restriction Meta has since lifted: the admin's warning stays, and nothing is held.
  accepted(
    "storeWhatsappEvents restriction",
    await organization.storeWhatsappEvents({
      messages: [],
      statuses: [],
      templateStatuses: [],
      templateCategories: [],
      numberEvents: [
        { kind: "restricted", until: Date.now() + 24 * 60 * 60_000 },
        { kind: "unrestricted" },
      ],
    }),
  );
  if (options.qa) {
    await seedQaData(organization, {
      admin,
      officeId: office.id,
      juanId: practitioner.id,
      devConsultId: medicalService.id,
      devPatientIds,
    });
  }
}
