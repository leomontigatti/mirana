import { getTableName } from "drizzle-orm";
import type { SQLiteTable } from "drizzle-orm/sqlite-core";

import { liveTopics } from "#/lib/live-updates.ts";
import type { LiveTopic } from "#/lib/live-updates.ts";

import {
  appointment,
  closure,
  medicalService,
  member,
  notification,
  office,
  optOutDecision,
  patient,
  practitioner,
  room,
  schedule,
  timeOff,
} from "#/organization/schema.ts";
import {
  conversation,
  conversationPatient,
  handoff,
  handoffRecipient,
  inboxSettings,
  optOutHold,
  outboxMessage,
  whatsappMessage,
} from "#/organization/whatsapp-schema.ts";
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
  notifications: [notification],
  inbox: [
    conversation,
    conversationPatient,
    handoff,
    handoffRecipient,
    inboxSettings,
    lateReply,
    member,
    optOutDecision,
    optOutHold,
    outboxMessage,
    patient,
    practitioner,
    whatsappMessage,
  ],
};

/** The topics a transaction that wrote the tables named `tables` changes. */
export function topicsOf(tables: ReadonlySet<string>): LiveTopic[] {
  return liveTopics.filter((topic) =>
    topicTables[topic].some((table) => tables.has(getTableName(table))),
  );
}
