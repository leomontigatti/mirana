import { getTableName } from "drizzle-orm";
import type { SQLiteTable } from "drizzle-orm/sqlite-core";

import { liveTopics } from "#/lib/live-updates.ts";
import type { LiveTopic } from "#/lib/live-updates.ts";

import {
  appointment,
  auditLog,
  closure,
  coverage,
  guardian,
  insurer,
  medicalService,
  member,
  notification,
  office,
  optOutDecision,
  organization,
  patient,
  patientEditor,
  practitioner,
  room,
  schedule,
  timeOff,
} from "#/organization/schema.ts";
import { modelUsage, transcriptionUsage } from "#/organization/assistant-usage-schema.ts";
import { eventTime, messageChange, rejectedWebhookEvent } from "#/organization/webhook-schema.ts";
import {
  communicationRules,
  conversation,
  conversationPatient,
  handoff,
  handoffRecipient,
  inboxSettings,
  medicalServiceTemplate,
  optOutHold,
  outboxMessage,
  proposal,
  template,
  whatsappMessage,
  whatsappTemplate,
} from "#/organization/whatsapp-schema.ts";
import {
  whatsappConnection,
  whatsappNumberHold,
  whatsappOtherRestriction,
} from "#/organization/whatsapp-number-schema.ts";
import { lateReply } from "#/organization/late-reply-schema.ts";

// The tables each live topic's reads come from: a committed write to one of
// them signals the topic (docs/adr/0016-live-updates-by-signal.md). Coarse on purpose:
// the calendar's week and the "to reschedule" count are both computed from the
// appointments and the working time they sit in, and a signal names no row.
const schedulingTables: readonly SQLiteTable[] = [
  appointment,
  closure,
  medicalService,
  member,
  office,
  patient,
  practitioner,
  room,
  schedule,
  timeOff,
];

const topicTables: Record<LiveTopic, readonly SQLiteTable[]> = {
  calendar: schedulingTables,
  toReschedule: schedulingTables,
  // A handoff's notification reads the handoff's state, such as a held reply
  // dropped, which changes with no write to its notification.
  notifications: [handoff, notification],
  // A patient's page: who edits the patient decides whether a member sees them in full.
  patientPage: [patientEditor],
  inbox: [
    conversation,
    conversationPatient,
    handoff,
    guardian,
    handoffRecipient,
    inboxSettings,
    lateReply,
    member,
    optOutDecision,
    optOutHold,
    organization,
    outboxMessage,
    patient,
    practitioner,
    whatsappMessage,
    whatsappTemplate,
  ],
};

// The tables no live query reads: the audit trail, usage records, the
// directory of coverage, the WhatsApp connection and
// template settings, and the assistant's proposals, the log of edits and deletions. A table is in a topic's list or here, and
// `live-topics.test.ts` fails for a new table in neither.
export const silentTables: readonly SQLiteTable[] = [
  auditLog,
  communicationRules,
  coverage,
  eventTime,
  insurer,
  medicalServiceTemplate,
  modelUsage,
  messageChange,
  proposal,
  rejectedWebhookEvent,
  template,
  transcriptionUsage,
  whatsappConnection,
  whatsappNumberHold,
  whatsappOtherRestriction,
];

/** The topics a transaction that wrote the tables named `tables` changes. */
export function topicsOf(tables: ReadonlySet<string>): LiveTopic[] {
  return liveTopics.filter((topic) =>
    topicTables[topic].some((table) => tables.has(getTableName(table))),
  );
}
