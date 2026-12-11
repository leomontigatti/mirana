import * as z from "zod";

/**
 * The organization's WhatsApp number (`src/organization/whatsapp-connection.ts`):
 * connected, failed (Meta refused its token), or disconnected by an admin.
 */
export const connectionStates = ["connected", "failed", "disconnected"] as const;

export type ConnectionState = (typeof connectionStates)[number];

/** How a number is connected: a new one on the Cloud API alone, or the WhatsApp Business app's kept beside it (the contract's `ConnectionMode`). */
export const connectionModes = ["cloudApi", "coexistence"] as const;
export type ConnectionMode = (typeof connectionModes)[number];

/** What Embedded Signup's popup returns, which the Worker completes the connection with. */
const metaId = z.string().regex(/^\d{1,32}$/);

/**
 * What the signup popup returned (ADR-0020 § Connecting and disconnecting): a
 * new number names itself; a WhatsApp Business app number's finish names only
 * the account, whose number the channel reads.
 */
export const signupCompletionSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("cloudApi"),
    code: z.string().trim().min(1).max(2048),
    phoneNumberId: metaId,
    businessAccountId: metaId,
  }),
  z.object({
    mode: z.literal("coexistence"),
    code: z.string().trim().min(1).max(2048),
    businessAccountId: metaId,
  }),
]);

export type SignupCompletion = z.input<typeof signupCompletionSchema>;

const messagingLimitsLowestFirst = [
  "TIER_50",
  "TIER_250",
  "TIER_2K",
  "TIER_10K",
  "TIER_100K",
  "TIER_UNLIMITED",
] as const;

/**
 * Meta's messaging limits: how many people the number may start conversations
 * with a day, each as the settings and notifications name it.
 */
export const messagingLimitLabels = new Map(
  Object.entries({
    TIER_50: "50 personas por día",
    TIER_250: "250 personas por día",
    TIER_2K: "2.000 personas por día",
    TIER_10K: "10.000 personas por día",
    TIER_100K: "100.000 personas por día",
    TIER_UNLIMITED: "Sin límite",
  } satisfies Record<(typeof messagingLimitsLowestFirst)[number], string>),
);

/** Whether `next` is a lower messaging limit than `previous`; a limit Meta gave none or an unknown one is neither. */
export function isLowerLimit(previous: string | null, next: string) {
  const order: readonly string[] = messagingLimitsLowestFirst;
  const before = previous === null ? -1 : order.indexOf(previous);
  const after = order.indexOf(next);
  return before >= 0 && after >= 0 && after < before;
}

/**
 * Why the number cannot start conversations for now, which holds every
 * message mirana starts: Meta restricted it, disabled its account, or
 * refused a send for a rate limit.
 */
export const numberHoldReasons = ["restricted", "disabled", "rateLimited"] as const;

export type NumberHoldReason = (typeof numberHoldReasons)[number];

/**
 * The business account's costs in WhatsApp Manager, where Meta shows what it
 * bills the organization for its messages. Meta documents no address with the
 * account's id; WhatsApp Manager's own pages take it as `waba_id`.
 */
export function whatsappManagerCostsUrl(businessAccountId: string) {
  return `https://business.facebook.com/wa/manage/insights/?waba_id=${encodeURIComponent(businessAccountId)}`;
}
