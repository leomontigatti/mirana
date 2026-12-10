import { beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { fakeChannel } from "#/dev/fake-channel.ts";
import { connectDevNumber, seedDevAccounts, seedDevOrganization } from "#/dev/seed.ts";
import { devPassword, devPatients, devPeople } from "#/dev/world.ts";
import { qaPatients, qaPractitioner } from "#/dev/qa-world.ts";
import {
  expectOk,
  freshOrganization,
  inStorage,
} from "#/organization/organization.test-support.ts";
import { whatsappConnection } from "#/organization/whatsapp-number-schema.ts";
import { betterAuthSession } from "#/server/auth.ts";
import { appRequest, applyAuthMigrations, authEnv, signIn } from "#/test-support/better-auth.ts";
import { devOrganizationId, resolveCaller } from "#/server/caller.ts";

// The dev seed runs every step through the object's methods and throws on a
// refusal, so seeding a fresh object is the test that the data obeys the rules.

// The fake channel `pnpm dev` runs on (`src/dev/fake-channel.ts`).
vi.mock(import("#/organization/whatsapp-channel.ts"), () => ({
  channelFor: () => fakeChannel,
}));

const admin = { userId: devPeople.admin.userId };

async function connection(organization: ReturnType<typeof freshOrganization>["organization"]) {
  return expectOk(await organization.whatsappSettings(admin)).connection;
}

describe("seedDevOrganization", () => {
  it("seeds the dev world alone without qa", async () => {
    const { organization, organizationId } = freshOrganization();
    await seedDevOrganization(organization, organizationId);
    const { total } = expectOk(await organization.listPatients(admin, { includeInactive: false }));
    expect(total).toBe(devPatients.length);
  });

  it("adds the QA world with qa: patients, conversations and appointments to reschedule", async () => {
    const { organization, organizationId } = freshOrganization();
    await seedDevOrganization(organization, organizationId, { qa: true });

    const patients = expectOk(await organization.listPatients(admin, { includeInactive: false }));
    const activeQaPatients = qaPatients.filter((patient) => !patient.inactive);
    expect(patients.total).toBe(devPatients.length + activeQaPatients.length);

    const conversations = expectOk(await organization.listConversations(admin, {}));
    expect(conversations.total).toBe(8);

    const toReschedule = expectOk(await organization.countToReschedule(admin));
    expect(toReschedule.count).toBeGreaterThan(0);

    // A rotation that cycles through a few patients leaves the rest with no appointments.
    const booked = [];
    for (const patient of patients.patients) {
      const upcoming = expectOk(await organization.countPatientUpcoming(admin, { id: patient.id }));
      if (upcoming.count > 0) {
        booked.push(patient.id);
      }
    }
    expect(booked.length).toBeGreaterThan(patients.total / 2);

    const members = await organization.activeMembers();
    expect(members.map((member) => member.name)).toContain("Laura Prueba");
  });
});

describe("connectDevNumber", () => {
  it("connects the fake number of a dev organization seeded before the channel", async () => {
    const { organization, organizationId } = freshOrganization();
    await seedDevOrganization(organization, organizationId);
    await inStorage(organization, (database) => database.delete(whatsappConnection).run());

    await connectDevNumber(organization);

    expect(await connection(organization)).toMatchObject({ state: "connected" });
  });

  it("leaves a number the developer disconnected as it is", async () => {
    const { organization, organizationId } = freshOrganization();
    await seedDevOrganization(organization, organizationId);
    expectOk(await organization.disconnectWhatsapp(admin));

    await connectDevNumber(organization);

    expect(await connection(organization)).toMatchObject({ state: "disconnected" });
  });
});

describe("seedDevAccounts", () => {
  beforeAll(() => applyAuthMigrations());

  it("lets each dev member sign in with the dev password, into the dev organization, when seeded twice", async () => {
    await seedDevAccounts(authEnv);
    await seedDevAccounts(authEnv);

    for (const person of [devPeople.admin, devPeople.receptionist, qaPractitioner]) {
      const cookie = await signIn({ email: person.email, password: devPassword });
      const resolved = await resolveCaller(
        appRequest(cookie),
        authEnv,
        "betterAuth",
        betterAuthSession(authEnv),
      );
      expect(resolved.ok && resolved).toMatchObject({
        caller: { userId: person.userId },
        organizationId: devOrganizationId,
      });
    }
  });
});
