import type { ShownStatus } from "#/components/whatsapp-status.tsx";
import type { InboxMessage } from "#/organization/inbox.ts";
import type { QueuedReopen } from "#/organization/late-replies.ts";
import type { ShownLateReply, WithdrawnReply } from "#/organization/late-replies-shown.ts";

import { byDay } from "#/routes/_app/conversaciones/-labels.ts";

// What the conversation's chat shows, and how it groups it: the messages,
// and what has not gone yet where it was written, the reopen template before
// the replies that wait behind it, and where a waiting reply was withdrawn, a
// line saying so. Within a day, the items one sender sent in a row, each less
// than 5 minutes after the one before and in the same status, are a run, drawn
// as one group with one footer, its last item's (`-chat.tsx`).

export type ChatItem =
  | { kind: "message"; at: number; message: InboxMessage }
  | { kind: "reopen"; at: number; reopen: QueuedReopen }
  | { kind: "lateReply"; at: number; reply: ShownLateReply }
  | { kind: "withdrawn"; at: number; reply: WithdrawnReply };

/** What a run holds: anything but a withdrawn reply's line. */
export type RunItem = Exclude<ChatItem, { kind: "withdrawn" }>;

/** A day's rows: a run of items, named by its first, or a withdrawn reply's line. */
export type ChatRow =
  | { kind: "run"; id: string; items: RunItem[] }
  | { kind: "withdrawn"; item: Extract<ChatItem, { kind: "withdrawn" }> };

/** Every item of the chat, oldest first. */
export function chatItems(conversation: {
  messages: InboxMessage[];
  queuedReopen: QueuedReopen | null;
  lateReplies: ShownLateReply[];
  withdrawnReplies: WithdrawnReply[];
}): ChatItem[] {
  const { queuedReopen } = conversation;
  const items: ChatItem[] = [
    ...conversation.messages.map((message) => ({
      kind: "message" as const,
      at: message.sentAt,
      message,
    })),
    ...(queuedReopen
      ? [{ kind: "reopen" as const, at: queuedReopen.queuedAt, reopen: queuedReopen }]
      : []),
    ...conversation.lateReplies.map((reply) => ({
      kind: "lateReply" as const,
      at: reply.writtenAt,
      reply,
    })),
    ...conversation.withdrawnReplies.map((reply) => ({
      kind: "withdrawn" as const,
      at: reply.withdrawnAt,
      reply,
    })),
  ];
  // A stable sort: the reopen template, queued with the first reply behind it, stays before it.
  return items.sort((first, second) => first.at - second.at);
}

/** An item's key, unique across kinds. */
export function itemKey(item: ChatItem) {
  if (item.kind === "message") {
    return `message-${item.message.id}`;
  }
  return item.kind === "reopen" ? `reopen-${item.reopen.id}` : `${item.kind}-${item.reply.id}`;
}

/** A run breaks where 5 minutes or more pass between two of its items. */
const runGap = 5 * 60_000;

/** What a late reply's state shows as a message's status. */
const lateReplyStatuses = {
  waiting: "waiting",
  notDelivered: "failed",
  unconfirmed: "unconfirmed",
} as const satisfies Record<ShownLateReply["state"], ShownStatus>;

/** An outgoing item's status, which its run's footer shows; `null` for the patient's, which have none. */
export function statusOf(item: RunItem): ShownStatus | null {
  if (item.kind === "reopen") {
    return "queued";
  }
  if (item.kind === "lateReply") {
    return lateReplyStatuses[item.reply.state];
  }
  return item.message.status;
}

/** Whether `item` goes on in the run that `previous` ends: the same sender, soon after, in the same status. */
function continuesRun(previous: RunItem, item: RunItem) {
  return (
    senderOf(previous) === senderOf(item) &&
    item.at - previous.at < runGap &&
    statusOf(previous) === statusOf(item)
  );
}

/** Who sent the item, as one run: the patient, a template, the phone, a member, or the assistant. */
function senderOf(item: RunItem) {
  if (item.kind === "reopen") {
    return "template";
  }
  if (item.kind === "lateReply") {
    return `member:${item.reply.writer}`;
  }
  const { message } = item;
  if (message.direction === "incoming") {
    return "patient";
  }
  if (message.type === "template") {
    return "template";
  }
  if (message.fromPhone) {
    return "phone";
  }
  return message.sentBy === null ? "assistant" : `member:${message.sentBy}`;
}

/** A day's `items`, in their order, split into runs where one does not go on, and around each withdrawn line. */
export function chatRows(items: ChatItem[]): ChatRow[] {
  const rows: ChatRow[] = [];
  for (const item of items) {
    if (item.kind === "withdrawn") {
      rows.push({ kind: "withdrawn", item });
      continue;
    }
    const last = rows.at(-1);
    const previous = last?.kind === "run" ? last.items.at(-1) : undefined;
    if (last?.kind === "run" && previous && continuesRun(previous, item)) {
      last.items.push(item);
    } else {
      rows.push({ kind: "run", id: itemKey(item), items: [item] });
    }
  }
  return rows;
}

/** The id of the run holding message `messageId`, or `null` when no run does. */
export function runHolding(rows: ChatRow[], messageId: string) {
  const run = rows.find(
    (row) =>
      row.kind === "run" &&
      row.items.some((item) => item.kind === "message" && item.message.id === messageId),
  );
  return run?.kind === "run" ? run.id : null;
}

/** The chat's items by day, each day's split into rows. */
export function chatDays(items: ChatItem[], now: number) {
  return byDay(items, (item) => item.at, now).map((day) => ({
    label: day.label,
    rows: chatRows(day.items),
  }));
}

/** The day of the first run in view, named as its separator names it; `null` with none in view. */
export function floatingDay(days: ReturnType<typeof chatDays>, visibleRunIds: string[]) {
  const shown = days.find((day) =>
    day.rows.some((row) => row.kind === "run" && visibleRunIds.includes(row.id)),
  );
  return shown?.label ?? null;
}
