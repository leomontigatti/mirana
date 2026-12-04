import { createServerFn } from "@tanstack/react-start";
import { deleteCookie, getRequest, setCookie } from "@tanstack/react-start/server";
import * as z from "zod";

import { seedDevAccounts, seedDevOrganization } from "#/dev/seed.ts";
import { authFor } from "#/server/auth.ts";
import { devOrganizationId, devUserCookie, organizationObject } from "#/server/caller.ts";
import { currentAuthMode, forwardCookies, workerEnv } from "#/server/with-organization.ts";

// Signing in and out. With Better Auth's secret, the member signs in with
// email and password on `/ingresar`, which posts to Better Auth's own route
// (`src/lib/password-sign-in.ts`), and signs out here; with a Clerk
// secret, Clerk's own components sign in and out (ADR-0009,
// `src/components/sign-in-provider.tsx`); with neither, the dev sign-in picks a
// member of the dev organization, seeded on its first use (`src/dev/seed.ts`).

function devOrganization() {
  return organizationObject(workerEnv, devOrganizationId);
}

/** The dev organization's active members, seeding it on its first use. */
async function seededDevMembers() {
  const organization = devOrganization();
  const members = await organization.activeMembers();
  if (members.length > 0) {
    return members;
  }
  await seedDevOrganization(organization, devOrganizationId, { qa: import.meta.env.DEV });
  return organization.activeMembers();
}

/** Which sign-in every page runs under (`SignInProvider`), with Clerk's publishable key. */
export const getSignInConfig = createServerFn({ method: "GET" }).handler(() => {
  const mode = currentAuthMode();
  if (mode !== "clerk") {
    return { mode };
  }
  const publishableKey = workerEnv.CLERK_PUBLISHABLE_KEY;
  if (!publishableKey) {
    throw new Error("CLERK_PUBLISHABLE_KEY is required beside CLERK_SECRET_KEY");
  }
  return { mode, publishableKey };
});

/**
 * The sign-in the page shows: the email and password form, Clerk's, or the
 * dev one with the members it offers. The dev server with Better Auth's secret
 * seeds the dev organization and its members' accounts, so they sign in with
 * the dev password (`src/dev/world.ts`).
 */
export const getSignIn = createServerFn({ method: "GET" }).handler(async () => {
  const mode = currentAuthMode();
  if (mode === "betterAuth") {
    if (import.meta.env.DEV) {
      await seededDevMembers();
      await seedDevAccounts(workerEnv);
    }
    return { mode };
  }
  if (mode === "clerk") {
    return { mode };
  }
  return { mode, members: await seededDevMembers() };
});

/** Ends the Better Auth session on the server, and its cookies in the browser. */
export const signOutOfBetterAuth = createServerFn({ method: "POST" }).handler(async () => {
  const { headers } = await authFor(workerEnv).api.signOut({
    headers: getRequest().headers,
    returnHeaders: true,
  });
  forwardCookies(headers.getSetCookie());
  return { ok: true as const };
});

/** Signs in as an active member of the dev organization; refused outside dev mode. */
export const signInAsDevMember = createServerFn({ method: "POST" })
  .validator(z.object({ userId: z.string().min(1) }))
  .handler(async ({ data }) => {
    if (currentAuthMode() !== "dev") {
      return { ok: false as const, reason: "notDevMode" as const };
    }
    const members = await devOrganization().activeMembers();
    if (!members.some((member) => member.userId === data.userId)) {
      return { ok: false as const, reason: "unknownMember" as const };
    }
    setCookie(devUserCookie, data.userId, { path: "/", httpOnly: true, sameSite: "lax" });
    return { ok: true as const };
  });

/** Ends the dev sign-in's session. */
export const signOutOfDev = createServerFn({ method: "POST" }).handler(() => {
  deleteCookie(devUserCookie, { path: "/" });
  return { ok: true as const };
});
