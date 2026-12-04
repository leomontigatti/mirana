import { appendResponseHeader, getRequest } from "@tanstack/react-start/server";
import { env } from "cloudflare:workers";

import type { Caller } from "#/organization/members.ts";
import type { Organization } from "#/organization/organization.ts";
import { betterAuthSession } from "#/server/auth.ts";
import { authMode, clerkSession, resolveCaller } from "#/server/caller.ts";
import type { VerifySession, WorkerEnv } from "#/server/caller.ts";

export const workerEnv: WorkerEnv = env;

/** Which sign-in this Worker serves (`authMode`). */
export function currentAuthMode() {
  return authMode(workerEnv, import.meta.env.DEV);
}

/** Puts the cookies a Better Auth call set on the response being served. */
export function forwardCookies(cookies: string[]) {
  if (cookies.length > 0) {
    appendResponseHeader("set-cookie", cookies);
  }
}

/** The verifier of this Worker's sessions: Better Auth's or Clerk's. */
export function currentSessions(): VerifySession {
  return currentAuthMode() === "betterAuth"
    ? betterAuthSession(workerEnv, forwardCookies)
    : clerkSession(workerEnv);
}

/**
 * An RPC result as a server function returns it: RPC adds `Symbol.dispose` to
 * every object it returns, which is the stub's handle, not data.
 */
type Data<T> = T extends Disposable ? Omit<T, typeof Symbol.dispose> : T;

/**
 * The shared step in front of every server function: resolves the caller and
 * their organization's object from the request's session, and runs `work`
 * with them. The object authorizes the caller itself; a request with no
 * session is refused here. A refusal is a result, never a throw.
 */
export async function withOrganization<T>(
  work: (organization: DurableObjectStub<Organization>, caller: Caller) => T,
): Promise<Data<Awaited<T>> | { ok: false; reason: "unauthenticated" }> {
  const mode = currentAuthMode();
  const resolved = await resolveCaller(getRequest(), workerEnv, mode, currentSessions());
  if (!resolved.ok) {
    return resolved;
  }
  return (await work(resolved.organization, resolved.caller)) as Data<Awaited<T>>;
}
