import { betterAuth } from "better-auth/minimal";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { hashPassword } from "better-auth/crypto";
import { admin } from "better-auth/plugins/admin";
import { haveIBeenPwned } from "better-auth/plugins/haveibeenpwned";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import { maxPasswordBytes, minPasswordLength } from "#/lib/password-change.ts";
import * as schema from "#/server/auth-schema.ts";
import type { VerifySession, WorkerEnv } from "#/server/caller.ts";

// Staff sign-in with Better Auth: email and password, with users, accounts and
// sessions in the `AUTH_DB` D1 database (`auth-schema.ts`). It serves
// `/api/auth/*` (`src/routes/api/auth/$.ts`) when BETTER_AUTH_SECRET is set
// (`authMode`). There is no public sign-up: users are created by the
// organization's setup and its admins (`src/organization/accounts.ts`). Each
// user carries their organization, which the session exposes and the
// request-to-caller step reads; nothing the browser sends can set it.

const day = 60 * 60 * 24;

/** Sign-in attempts one client address may make in a minute. */
export const signInRateLimit = { window: 60, max: 10 };

function createAuth(secret: string, database: D1Database, baseURL: string | undefined) {
  return betterAuth({
    secret,
    // Production's address; without it Better Auth takes each request's own (dev, tests).
    baseURL,
    database: drizzleAdapter(drizzle(database), { provider: "sqlite", schema }),
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      // Only printable ASCII passes mirana's own checks, so bytes and characters agree.
      minPasswordLength,
      maxPasswordLength: maxPasswordBytes,
    },
    user: {
      additionalFields: {
        organizationId: { type: "string", required: true, input: false },
      },
    },
    // Counted in D1 per client address, which only Cloudflare's
    // `CF-Connecting-IP` names: `X-Forwarded-For` is whatever the client sent.
    rateLimit: {
      enabled: true,
      storage: "database",
      customRules: { "/sign-in/email": signInRateLimit },
    },
    advanced: {
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
      // The Worker has no NODE_ENV for Better Auth to tell production by.
      // Localhost is a secure context, so the dev server keeps its cookies.
      useSecureCookies: true,
    },
    session: {
      expiresIn: 7 * day,
      updateAge: day,
      // A signed copy of the session in a cookie spares a D1 read for a
      // minute: a session deleted at sign-out is refused once it passes.
      cookieCache: { enabled: true, maxAge: 60 },
    },
    plugins: [
      // A banned user is a deactivated member (`setBanned`), refused with the
      // `BANNED_USER` code. `handleAuthRequest` serves none of its routes.
      admin(),
      // Guards Better Auth's own password routes, which `handleAuthRequest`
      // does not serve; the staff screens' writes check `isPasswordCompromised`
      // themselves (`src/organization/accounts.ts`).
      haveIBeenPwned(),
    ],
  });
}

type Auth = ReturnType<typeof createAuth>;

const built = new WeakMap<WorkerEnv, Auth>();

/** The Worker's Better Auth, built once per environment; it needs the secret. */
export function authFor(env: WorkerEnv): Auth {
  let auth = built.get(env);
  if (!auth) {
    if (!env.BETTER_AUTH_SECRET) {
      throw new Error("Better Auth needs BETTER_AUTH_SECRET");
    }
    auth = createAuth(env.BETTER_AUTH_SECRET, env.AUTH_DB, env.BETTER_AUTH_URL);
    built.set(env, auth);
  }
  return auth;
}

/**
 * The routes of Better Auth's the app uses: the browser's sign-in, and
 * sign-out. Every other one (changing a password, editing a user, revoking
 * sessions) would skip the app's own rules, which its server functions keep.
 */
const servedRoutes = new Set(["/api/auth/sign-in/email", "/api/auth/sign-out"]);

/** Serves `/api/auth/*`: a POST to a route of `servedRoutes`, and 404 to anything else. */
export function handleAuthRequest(request: Request, env: WorkerEnv): Promise<Response> {
  if (request.method !== "POST" || !servedRoutes.has(new URL(request.url).pathname)) {
    return Promise.resolve(new Response(null, { status: 404 }));
  }
  return authFor(env).handler(request);
}

/**
 * Verifies the Better Auth session of a request, from its cookies. A session
 * read past its cookie cache, or renewed, sets new cookies: `forwardCookies`
 * puts them on the response, or the browser keeps the old ones.
 */
export function betterAuthSession(
  env: WorkerEnv,
  forwardCookies: (cookies: string[]) => void = () => {},
): VerifySession {
  return async (request) => {
    const { headers, response } = await authFor(env).api.getSession({
      headers: request.headers,
      returnHeaders: true,
    });
    forwardCookies(headers.getSetCookie());
    return response
      ? { userId: response.user.id, organizationClaim: response.user.organizationId }
      : null;
  };
}

interface CredentialUser {
  /** A fixed id, for the dev seed's members; Better Auth makes one otherwise. */
  id?: string;
  name: string;
  email: string;
  password: string;
  organizationId: string;
}

/** The user who holds `email`, in any organization. */
export function findAuthUser(env: WorkerEnv, email: string) {
  return drizzle(env.AUTH_DB)
    .select({ userId: schema.user.id, organizationId: schema.user.organizationId })
    .from(schema.user)
    .where(eq(schema.user.email, email.toLowerCase()))
    .get();
}

/**
 * Creates a user who signs in with `password`, in `organizationId`; refused
 * when the email already has a user, in any organization.
 */
export async function createCredentialUser(
  env: WorkerEnv,
  input: CredentialUser,
): Promise<{ ok: true; userId: string } | { ok: false; reason: "emailTaken" }> {
  const { password, ...person } = input;
  if (await findAuthUser(env, person.email)) {
    return { ok: false, reason: "emailTaken" };
  }
  const context = await authFor(env).$context;
  const created = await context.internalAdapter.createUser(
    { ...person, emailVerified: false },
    { method: "admin" },
  );
  await linkCredentialAccount(context, created.id, password);
  return { ok: true, userId: created.id };
}

async function linkCredentialAccount(
  context: Awaited<Auth["$context"]>,
  userId: string,
  password: string,
) {
  await context.internalAdapter.linkAccount({
    userId,
    providerId: "credential",
    accountId: userId,
    password: await hashPassword(password),
  });
}

/**
 * Replaces the password `userId` signs in with. A user whose create was
 * interrupted between its two writes has no password yet: it gets one here,
 * which is how adopting the user, or an admin's reset, repairs it.
 */
export async function setCredentialPassword(env: WorkerEnv, userId: string, password: string) {
  const context = await authFor(env).$context;
  if (!(await context.internalAdapter.findCredentialAccount(userId))) {
    await linkCredentialAccount(context, userId, password);
    return;
  }
  await context.internalAdapter.updatePassword(userId, await hashPassword(password));
}

/** Whether `password` is the one `userId` signs in with. */
export async function verifyCredentialPassword(env: WorkerEnv, userId: string, password: string) {
  const context = await authFor(env).$context;
  const account = await context.internalAdapter.findCredentialAccount(userId);
  return account?.password ? context.password.verify({ hash: account.password, password }) : false;
}

/** Ends every session of `userId`: each is refused once its cookie cache expires. */
export async function endUserSessions(env: WorkerEnv, userId: string) {
  await (await authFor(env).$context).internalAdapter.deleteUserSessions(userId);
}

/**
 * Ends every session of the request's user but the request's own: what
 * changing your own password does. `forwardCookies` takes the cookies the
 * request's session was renewed with, as in `betterAuthSession`.
 */
export async function endOtherSessions(
  env: WorkerEnv,
  request: Request,
  forwardCookies: (cookies: string[]) => void = () => {},
) {
  const { headers } = await authFor(env).api.revokeOtherSessions({
    headers: request.headers,
    returnHeaders: true,
  });
  forwardCookies(headers.getSetCookie());
}

/** Bans `userId`, which refuses their next sign-in, or lifts the ban. */
export async function setBanned(env: WorkerEnv, userId: string, banned: boolean) {
  await (await authFor(env).$context).internalAdapter.updateUser(userId, { banned });
}
