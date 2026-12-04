import { liveCallerHeader } from "#/organization/live-channel.ts";
import { resolveCaller } from "#/server/caller.ts";
import type { AuthMode, VerifySession, WorkerEnv } from "#/server/caller.ts";

/**
 * A member's browser opening its live channel (docs/adr/0016-live-updates-by-signal.md):
 * the caller comes from the verified session, as the step in front of every
 * server function takes it, and nothing the browser sends names the
 * organization or the member. An upgrade from a page of another origin, which
 * the browser would send with the member's cookies, is refused. The Worker
 * hands the upgrade to the organization's object, which authorizes the member
 * against its member table before it accepts the socket.
 */
export async function serveLiveSocket(
  request: Request,
  env: WorkerEnv,
  mode: AuthMode,
  verifySession: VerifySession,
): Promise<Response> {
  if (request.headers.get("origin") !== new URL(request.url).origin) {
    return new Response(null, { status: 403 });
  }
  const resolved = await resolveCaller(request, env, mode, verifySession);
  if (!resolved.ok) {
    return new Response(null, { status: 401 });
  }
  const headers = new Headers(request.headers);
  headers.set(liveCallerHeader, resolved.caller.userId);
  return resolved.organization.fetch(new Request(request, { headers }));
}
