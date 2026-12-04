import type { GraphApiSettings, SignupSettings } from "#/organization/graph-api.ts";
import type { Caller } from "#/organization/members.ts";
import type { Organization } from "#/organization/organization.ts";
import type { WhatsappDirectory } from "#/server/whatsapp-directory.ts";

// The request-to-caller step (#131): the one place a request becomes a caller
// and an organization's object. The organization comes from the verified
// session (Better Auth's user), or in dev from the fixed dev organization;
// nothing the browser sends (a header, a parameter, a body) can name another.

/**
 * The Worker's bindings, vars and secrets, for the request side and the
 * organization's object alike: `Cloudflare.Env`, the type of every `env`
 * (`src/worker-env.d.ts`). Written by hand: nothing checks it against
 * `wrangler.jsonc` or the secrets a deploy sets.
 */
export interface WorkerEnv extends Omit<GraphApiSettings, "connectionFailed">, SignupSettings {
  ORGANIZATION: DurableObjectNamespace<Organization>;
  /** The one object mapping each connected WhatsApp number to its organization (ADR-0012). */
  WHATSAPP_DIRECTORY: DurableObjectNamespace<WhatsappDirectory>;
  /** Better Auth's users, accounts and sessions (`src/server/auth.ts`). */
  AUTH_DB: D1Database;
  /** A secret: signs Better Auth's cookies; its presence picks the Better Auth sign-in (`authMode`). */
  BETTER_AUTH_SECRET?: string;
  /**
   * `"true"` serves the dev sign-in from a build, for the browser suite, which
   * drives the production build with no keys. Never set on a deployed Worker.
   */
  DEV_SIGN_IN?: string;
  /** The bearer token the setup script sends; with none, setup is not served (`organization-setup.ts`). */
  SETUP_SECRET?: string;
  /** Meta's app secret, which signs each webhook call; with none, the webhook is not served (`whatsapp-webhook.ts`). */
  META_APP_SECRET?: string;
  /** The token Meta's webhook verification sends back, as set in Meta's app dashboard. */
  WHATSAPP_VERIFY_TOKEN?: string;
  /** Meta's test number's phone number id, until Embedded Signup (#159) connects each organization's own. */
  WHATSAPP_PHONE_NUMBER_ID?: string;
  /** The test number's WhatsApp Business account id, whose template status events the webhook stores. */
  WHATSAPP_BUSINESS_ACCOUNT_ID?: string;
  /** The organization whose object the test number's messages are stored in. */
  WHATSAPP_ORGANIZATION_ID?: string;
  ORGANIZATION_ENCRYPTION_KEY?: string;
  /** A secret: the assistant's model's API key (`src/organization/assistant-model.ts`). */
  ANTHROPIC_API_KEY?: string;
  /** Workers AI, which transcribes voice notes (`src/organization/transcription.ts`). */
  AI?: Ai;
  /** `"true"` answers Meta's calls inside the Worker, for the browser suite (`src/dev/fake-meta.ts`). */
  WHATSAPP_FAKE_META?: string;
  /** `"true"` fakes the assistant's model inside the Worker, for a browser check (`src/dev/fake-model.ts`). */
  ASSISTANT_FAKE_MODEL?: string;
}

/**
 * `betterAuth` with Better Auth's secret (`src/server/auth.ts`); `dev`, the
 * sign-in that picks a seeded member, otherwise.
 */
export type AuthMode = "betterAuth" | "dev";

/**
 * Which sign-in the Worker uses. Without a secret it is the dev sign-in, on the
 * dev server or with `DEV_SIGN_IN`; anywhere else, a deployed Worker among
 * them, it throws, so production refuses to run in dev mode.
 */
export function authMode(env: WorkerEnv, devServer: boolean): AuthMode {
  if (env.BETTER_AUTH_SECRET) {
    return "betterAuth";
  }
  if (devServer || env.DEV_SIGN_IN === "true") {
    return "dev";
  }
  throw new Error(
    "BETTER_AUTH_SECRET is required outside dev: set it with `wrangler secret put BETTER_AUTH_SECRET`",
  );
}

/** The organization every dev sign-in belongs to: the dev seed's (`src/dev/seed.ts`). */
export const devOrganizationId = "dev-organization";

/** The dev sign-in's cookie: the signed-in member's user id. */
export const devUserCookie = "underthing_dev_user";

/** A verified session's user and its organization, as the session carries it; null when signed out. */
export type VerifySession = (
  request: Request,
) => Promise<{ userId: string; organizationClaim: unknown } | null>;

function cookieOf(request: Request, name: string): string | undefined {
  for (const part of request.headers.get("cookie")?.split(";") ?? []) {
    const [key, ...value] = part.trim().split("=");
    if (key === name) {
      return decodeURIComponent(value.join("="));
    }
  }
  return undefined;
}

/**
 * An organization's object. `locationHint: "sam"` asks for South America;
 * Cloudflare creates objects hinted there in the US East today (ADR-0008). The
 * hint applies only when the object is first created.
 */
export function organizationObject(env: WorkerEnv, organizationId: string) {
  return env.ORGANIZATION.get(env.ORGANIZATION.idFromName(organizationId), {
    locationHint: "sam",
  });
}

export type ResolvedCaller =
  | {
      ok: true;
      caller: Caller;
      organizationId: string;
      organization: DurableObjectStub<Organization>;
    }
  | { ok: false; reason: "unauthenticated" };

/**
 * The caller of `request` and their organization's object: in `betterAuth`
 * mode from the verified session, in `dev` mode from the dev sign-in's
 * cookie. A request with neither, or a session with no
 * organization, is refused.
 */
export async function resolveCaller(
  request: Request,
  env: WorkerEnv,
  mode: AuthMode,
  verifySession: VerifySession,
): Promise<ResolvedCaller> {
  let userId: string | undefined;
  let organizationId: string | undefined;
  if (mode !== "dev") {
    const session = await verifySession(request);
    userId = session?.userId;
    const claim = session?.organizationClaim;
    organizationId = typeof claim === "string" && claim ? claim : undefined;
  } else {
    userId = cookieOf(request, devUserCookie) || undefined;
    organizationId = devOrganizationId;
  }
  if (!userId || !organizationId) {
    return { ok: false, reason: "unauthenticated" };
  }
  return {
    ok: true,
    caller: { userId },
    organizationId,
    organization: organizationObject(env, organizationId),
  };
}
