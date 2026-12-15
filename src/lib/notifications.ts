import * as z from "zod";

// Notifications to staff (docs/domain/messages.md § To staff): an event shown
// in the app to the members it concerns, each read or unread on its own.

export const notificationKinds = [
  "templateRejected",
  "templatePaused",
  "templateDisabled",
  "templateRecategorized",
  "numberRestricted",
  "numberDisabled",
  /** Meta put a restriction of another kind on the account, by Meta's word for it in `detail`. */
  "numberOtherRestricted",
  "numberRateLimited",
  "messagingLimitLowered",
  /** The number left mirana, by Meta's word for why in `detail` (ADR-0020 § Connecting and disconnecting). */
  "numberLeft",
  "handoff",
  "handoffReminder",
  "replyNotDelivered",
  /** A late reply's send to Meta got no answer: it may have reached the patient. */
  "replyUnconfirmed",
  /** A message judged an emergency in a conversation the member holds: the patient got the emergency reply. */
  "emergency",
  /** Meta reported a person's reply failed: the handoff it closed is open again. */
  "replyFailed",
  "optOut",
  "optOutReminder",
  /** A patient cancelled an appointment through the assistant: its time is free. */
  "appointmentCancelled",
  /** The assistant booked an appointment with the practitioner in a conversation. */
  "appointmentBooked",
  /** A number is connected and the assistant still misses something it needs (`src/organization/assistant-readiness.ts`). */
  "assistantSetup",
] as const;

export type NotificationKind = (typeof notificationKinds)[number];

export const notificationReferenceSchema = z.object({ notificationId: z.uuid() });

export type NotificationReference = z.input<typeof notificationReferenceSchema>;

export const notificationListSize = 50;
