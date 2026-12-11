// What Meta's Embedded Signup v4 popup tells the page (ADR-0010 § A new
// number, owned by the practice; ADR-0020 § Connecting and disconnecting for
// a WhatsApp Business app number). The popup posts a `WA_EMBEDDED_SIGNUP`
// message to the window when the admin finishes, cancels or hits an error;
// the code to exchange comes separately, through `FB.login`'s callback. Only
// a message from Facebook's own origin counts: any page could post one.

import type { SignupCompletion } from "#/lib/whatsapp.ts";

/** What a finished popup names: a new number, or only the account of a WhatsApp Business app number. */
type SignupFinished =
  | { mode: "cloudApi"; phoneNumberId: string; businessAccountId: string }
  | { mode: "coexistence"; businessAccountId: string };

export type SignupEvent =
  | { kind: "finished"; finished: SignupFinished }
  | { kind: "cancelled" }
  /** Meta's message, or `null` when the signup ended without a number to connect. */
  | { kind: "failed"; message: string | null };

function isFacebook(origin: string) {
  try {
    const { protocol, hostname } = new URL(origin);
    return (
      protocol === "https:" && (hostname === "facebook.com" || hostname.endsWith(".facebook.com"))
    );
  } catch {
    // Not a URL, such as `null` from a sandboxed frame: not Facebook.
    return false;
  }
}

function text(value: unknown) {
  return typeof value === "string" && value ? value : null;
}

export function signupEventOf(origin: string, data: unknown): SignupEvent | null {
  if (!isFacebook(origin) || typeof data !== "string") {
    return null;
  }
  let message: {
    type?: unknown;
    event?: unknown;
    data?: { error_message?: unknown; phone_number_id?: unknown; waba_id?: unknown };
  };
  try {
    message = JSON.parse(data) as typeof message;
  } catch {
    // Facebook's SDK posts other messages, not all of them JSON.
    return null;
  }
  if (message?.type !== "WA_EMBEDDED_SIGNUP") {
    return null;
  }
  const details = message.data ?? {};
  if (message.event === "CANCEL") {
    return { kind: "cancelled" };
  }
  if (message.event === "ERROR") {
    return { kind: "failed", message: text(details.error_message) };
  }
  const phoneNumberId = text(details.phone_number_id);
  const businessAccountId = text(details.waba_id);
  if (message.event === "FINISH" && phoneNumberId && businessAccountId) {
    return { kind: "finished", finished: { mode: "cloudApi", phoneNumberId, businessAccountId } };
  }
  // The WhatsApp Business app's number is the account's: Meta names only the account.
  if (message.event === "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING" && businessAccountId) {
    return { kind: "finished", finished: { mode: "coexistence", businessAccountId } };
  }
  return { kind: "failed", message: null };
}

export type SignupOutcome =
  | { kind: "completed"; completion: SignupCompletion }
  | { kind: "cancelled" }
  | { kind: "failed"; message: string | null };

/**
 * How the signup ended, once `FB.login` answered with `code` (`null` when the
 * admin closed the popup): completed only with both the code and what the
 * popup's message names, or `null` while that message is still to come.
 */
export function signupOutcomeOf(
  code: string | null,
  event: SignupEvent | null,
): SignupOutcome | null {
  if (event?.kind === "failed") {
    return event;
  }
  if (!code || event?.kind === "cancelled") {
    return { kind: "cancelled" };
  }
  if (event?.kind === "finished") {
    return { kind: "completed", completion: { code, ...event.finished } };
  }
  return null;
}
