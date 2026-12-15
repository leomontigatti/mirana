import { useCallback, useState } from "react";
import type { ReactNode } from "react";

import { Card, CardFooter } from "#/components/ui/card.tsx";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
  useMessageScroller,
  useMessageScrollerScrollable,
  useMessageScrollerVisibility,
} from "#/components/ui/message-scroller.tsx";
import { MessageGroup } from "#/components/ui/message.tsx";
import { WhatsappStatus } from "#/components/whatsapp-status.tsx";
import { formatDateTime, practiceTimeZone } from "#/lib/dates.ts";
import type { InboxMessage } from "#/organization/inbox.ts";
import type { QueuedReopen } from "#/organization/late-replies.ts";
import type { ShownLateReply, WithdrawnReply } from "#/organization/late-replies-shown.ts";
import type { ShownOptOut } from "#/organization/opt-out-holds.ts";

import {
  chatDays,
  chatItems,
  floatingDay,
  itemKey,
  runHolding,
} from "#/routes/_app/conversaciones/-chat-items.ts";
import type { ChatItem, ChatRow } from "#/routes/_app/conversaciones/-chat-items.ts";
import { ChatMessage, InboxChatMessage } from "#/routes/_app/conversaciones/-chat-message.tsx";
import type { RunPlace } from "#/routes/_app/conversaciones/-chat-message.tsx";
import { messageClock } from "#/routes/_app/conversaciones/-labels.ts";
import { LateReplyMessage } from "#/routes/_app/conversaciones/-late-replies.tsx";

// The conversation as a chat on shadcn's `message-scroller`, opening at the
// newest message: by day, oldest first, each run of one sender's items a
// `MessageGroup` (`-chat-items.ts`, `-chat-message.tsx`), and where a waiting
// reply was withdrawn, a muted line saying who withdrew it, without its
// words. It scrolls with no bar, fading at an edge with more past it, and the
// day of the first run in view floats at its top. The message a link points
// at is ringed, and its run scrolled to: the scroller tracks only its
// content's direct children, so a run is one item.

export function ConversationChat(props: {
  conversationId: string;
  messages: InboxMessage[];
  queuedReopen: QueuedReopen | null;
  lateReplies: ShownLateReply[];
  withdrawnReplies: WithdrawnReply[];
  optOuts: ShownOptOut[];
  /** The patient's initials for their avatar, or `null` for a number with no one patient. */
  patientInitials: string | null;
  /** The message a link pointed at, such as an opt-out's notification. */
  highlighted?: string;
  /** What sits under the chat, in the card's footer: the reply's box, told how to show a reply that went. */
  footer: (showNewest: () => void) => ReactNode;
}) {
  // The day `Hoy` names, read once: a page left open past midnight keeps its labels until it reloads.
  const [now] = useState(() => Date.now());
  const items = chatItems(props);
  const days = chatDays(items, now);
  const newest = items.at(-1);
  const linkedRun =
    props.highlighted === undefined
      ? null
      : runHolding(
          days.flatMap((day) => day.rows),
          props.highlighted,
        );
  const shown = {
    conversationId: props.conversationId,
    now,
    optOuts: props.optOuts,
    patientInitials: props.patientInitials,
    highlighted: props.highlighted,
  };
  return (
    // The page bounds its height: it grows into what the screen leaves it (`$conversationId.tsx`).
    <MessageScrollerProvider defaultScrollPosition="end" autoScroll>
      <Card className="min-h-96 grow basis-0">
        <div className="min-h-0 flex-1 overflow-hidden px-4">
          <MessageScroller>
            <ChatViewport
              day={(visible) => floatingDay(days, visible)}
              restorationId={`${props.conversationId}:${props.highlighted ?? ""}:${newest ? itemKey(newest) : ""}`}
              linkedRun={linkedRun}
            >
              <MessageScrollerContent>
                {days.map((day, index) => [
                  <MessageScrollerItem
                    key={`day-${index}-${day.label}`}
                    className="flex justify-center"
                  >
                    <p className="text-muted-foreground text-xs">{day.label}</p>
                  </MessageScrollerItem>,
                  ...day.rows.map((row) => (
                    <ChatRowItem
                      key={row.kind === "run" ? row.id : itemKey(row.item)}
                      row={row}
                      {...shown}
                    />
                  )),
                ])}
              </MessageScrollerContent>
            </ChatViewport>
            <MessageScrollerButton aria-label="Ir al último mensaje" />
          </MessageScroller>
        </div>
        <ChatFooter footer={props.footer} />
      </Card>
    </MessageScrollerProvider>
  );
}

/**
 * The card's footer, gone while it shows nothing, as the reply's box for
 * whoever does not hold the conversation. A reply that went scrolls the chat
 * to it, also from a linked message higher up, and the chat follows the end again.
 */
function ChatFooter(props: { footer: (showNewest: () => void) => ReactNode }) {
  const { scrollToEnd } = useMessageScroller();
  return (
    <CardFooter className="empty:hidden">
      {props.footer(() => scrollToEnd({ behavior: "smooth" }))}
    </CardFooter>
  );
}

/** The scroller's viewport, faded at an edge past which messages are hidden, under the day of the first run in view. */
function ChatViewport(props: {
  day: (visibleRunIds: string[]) => string | null;
  /**
   * What the router's scroll restoration knows the viewport by. After a
   * refresh it puts an element back where it was before, which would undo
   * following a new message to the end, or the jump to a linked message:
   * naming the viewport by the link and its newest item, it finds the old one
   * only when neither changed.
   */
  restorationId: string;
  /** The run a link points into, scrolled to in place of the newest message. */
  linkedRun: string | null;
  children: ReactNode;
}) {
  const { scrollToMessage } = useMessageScroller();
  const { linkedRun } = props;
  // The viewport's ref attaches after its items have registered, so the scroller can reach the run.
  const scrollToLinked = useCallback(
    (node: HTMLDivElement | null) => {
      if (node && linkedRun !== null) {
        scrollToMessage(linkedRun, { align: "center" });
      }
    },
    [linkedRun, scrollToMessage],
  );
  const scrollable = useMessageScrollerScrollable();
  const { visibleMessageIds } = useMessageScrollerVisibility();
  const day = scrollable.start ? props.day(visibleMessageIds) : null;
  return (
    <>
      <MessageScrollerViewport
        aria-label="Mensajes"
        ref={scrollToLinked}
        data-scroll-restoration-id={props.restorationId}
        className="no-scrollbar"
        data-hidden-above={scrollable.start || undefined}
        data-hidden-below={scrollable.end || undefined}
      >
        {props.children}
      </MessageScrollerViewport>
      {day && (
        <p className="bg-card text-muted-foreground absolute top-2 left-1/2 z-10 -translate-x-1/2 rounded-md px-2 py-1 text-xs shadow-xs">
          {day}
        </p>
      )}
    </>
  );
}

/** One row of a day: a run of one sender's items, or a withdrawn reply's line. */
function ChatRowItem({
  row,
  ...shown
}: {
  row: ChatRow;
  conversationId: string;
  now: number;
  optOuts: ShownOptOut[];
  patientInitials: string | null;
  highlighted: string | undefined;
}) {
  if (row.kind === "withdrawn") {
    const { reply } = row.item;
    return (
      <MessageScrollerItem className="flex justify-center">
        <p className="text-muted-foreground text-xs">
          {reply.writer} retiró una respuesta ·{" "}
          {formatDateTime(reply.withdrawnAt, practiceTimeZone)}
        </p>
      </MessageScrollerItem>
    );
  }
  return (
    <MessageScrollerItem messageId={row.id}>
      <MessageGroup>
        {row.items.map((item, at) => (
          <ChatRunItem
            key={itemKey(item)}
            item={item}
            place={{
              first: at === 0,
              last: at === row.items.length - 1,
              patientInitials: shown.patientInitials,
            }}
            {...shown}
          />
        ))}
      </MessageGroup>
    </MessageScrollerItem>
  );
}

/** One item of a run: a stored message, the queued reopen template, or a late reply. */
function ChatRunItem({
  item,
  place,
  ...shown
}: {
  item: Exclude<ChatItem, { kind: "withdrawn" }>;
  place: RunPlace;
  conversationId: string;
  now: number;
  optOuts: ShownOptOut[];
  highlighted: string | undefined;
}) {
  if (item.kind === "lateReply") {
    return <LateReplyMessage reply={item.reply} place={place} />;
  }
  if (item.kind === "reopen") {
    return (
      <ChatMessage
        outgoing
        sender="Plantilla"
        avatar="assistant"
        place={place}
        pending
        footer={
          <>
            {messageClock(item.at)}
            <WhatsappStatus status="queued" />
          </>
        }
      >
        {item.reopen.text}
      </ChatMessage>
    );
  }
  return <InboxChatMessage message={item.message} place={place} {...shown} />;
}
