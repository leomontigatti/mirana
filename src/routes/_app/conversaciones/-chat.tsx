import { BanIcon } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import type { ReactNode } from "react";

import { Card, CardFooter } from "#/components/shadcn/card.tsx";
import { Marker, MarkerContent } from "#/components/shadcn/marker.tsx";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
  useMessageScroller,
  useMessageScrollerScrollable,
} from "#/components/shadcn/message-scroller.tsx";
import { MessageGroup } from "#/components/shadcn/message.tsx";
import type { ConversationSummary, InboxMessage } from "#/organization/inbox.ts";
import type { QueuedReopen } from "#/organization/late-replies.ts";
import type { ShownLateReply, WithdrawnReply } from "#/organization/late-replies-shown.ts";
import type { ShownOptOut } from "#/organization/opt-out-holds.ts";

import {
  chatDays,
  chatItems,
  dayAbove,
  itemKey,
  runHolding,
  statusOf,
} from "#/routes/_app/conversaciones/-chat-items.ts";
import type { ChatRow, RunItem } from "#/routes/_app/conversaciones/-chat-items.ts";
import { ChatMessage, InboxChatMessage } from "#/routes/_app/conversaciones/-chat-message.tsx";
import type { RunFooter } from "#/routes/_app/conversaciones/-chat-message.tsx";
import { messageClock } from "#/routes/_app/conversaciones/-labels.ts";
import { LateReplyMessage } from "#/routes/_app/conversaciones/-late-replies.tsx";

// The conversation as a chat on shadcn's `message-scroller`, opening at the
// newest message: by day under a `marker` separator, oldest first, each run of one sender's items a
// `MessageGroup` (`-chat-items.ts`, `-chat-message.tsx`), and where a waiting
// reply was withdrawn, a muted line saying who withdrew it, without its
// words. It scrolls with no bar, fading at an edge with more past it, and the
// day of the first run in view floats at its top. The message a link points
// at is ringed, and its run scrolled to: the scroller tracks only its
// content's direct children, so a run is one item.

type Patient = ConversationSummary["patients"][number];

export function ConversationChat(props: {
  conversationId: string;
  messages: InboxMessage[];
  queuedReopen: QueuedReopen | null;
  lateReplies: ShownLateReply[];
  withdrawnReplies: WithdrawnReply[];
  optOuts: ShownOptOut[];
  /** The patients the header names, whom an opt-out of theirs need not name again. */
  patients: Patient[];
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
    patients: props.patients,
    highlighted: props.highlighted,
  };
  return (
    // The page bounds its height: it grows into what the screen leaves it (`$conversationId.tsx`).
    <MessageScrollerProvider defaultScrollPosition="end" autoScroll>
      <Card className="min-h-96 grow basis-0">
        <div className="min-h-0 flex-1 overflow-hidden px-4">
          <MessageScroller>
            <ChatViewport
              restorationId={`${props.conversationId}:${props.highlighted ?? ""}:${newest ? itemKey(newest) : ""}`}
              linkedRun={linkedRun}
            >
              <MessageScrollerContent>
                {days.map((day, index) => [
                  <MessageScrollerItem key={`day-${index}-${day.label}`} data-day={day.label}>
                    <Marker variant="separator">
                      <MarkerContent>{day.label}</MarkerContent>
                    </Marker>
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

/** The scroller's viewport, faded at an edge past which messages are hidden, under the day scrolled into. */
function ChatViewport(props: {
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
  const [scrolledDay, setScrolledDay] = useState<string | null>(null);
  // The viewport's ref attaches after its items have registered, so the scroller can reach the run;
  // from then on it keeps the floating day current.
  // The scroller passes the ref on without its cleanup, calling it with `null` when it goes.
  const stopWatching = useRef<(() => void) | null>(null);
  const attach = useCallback(
    (node: HTMLDivElement | null) => {
      stopWatching.current?.();
      stopWatching.current = null;
      if (node === null) {
        return;
      }
      if (linkedRun !== null) {
        scrollToMessage(linkedRun, {
          align: "center",
          scrollMargin: ringOffset(node, linkedRun),
        });
      }
      stopWatching.current = watchDayAtTop(node, setScrolledDay);
    },
    [linkedRun, scrollToMessage],
  );
  const scrollable = useMessageScrollerScrollable();
  const day = scrollable.start ? scrolledDay : null;
  return (
    <>
      <MessageScrollerViewport
        aria-label="Mensajes"
        ref={attach}
        data-scroll-restoration-id={props.restorationId}
        className="scrollbar-none"
        data-hidden-above={scrollable.start || undefined}
        data-hidden-below={scrollable.end || undefined}
      >
        {props.children}
      </MessageScrollerViewport>
      {day && (
        // A separator held at the top, on the card's colour, where the day's own one meets it.
        <div className="bg-card pointer-events-none absolute inset-x-0 top-0 z-10">
          <Marker variant="separator">
            <MarkerContent>{day}</MarkerContent>
          </Marker>
        </div>
      )}
    </>
  );
}

/**
 * Keeps `setDay` on the day at `viewport`'s top as it scrolls, as its items
 * change (a live update can add or drop a day) and as they resize; returns
 * what stops it.
 */
function watchDayAtTop(viewport: HTMLElement, setDay: (day: string | null) => void) {
  const update = () => setDay(dayAtTop(viewport));
  const items = new MutationObserver(update);
  items.observe(viewport, { childList: true, subtree: true });
  const sizes = new ResizeObserver(update);
  sizes.observe(viewport);
  if (viewport.firstElementChild) {
    sizes.observe(viewport.firstElementChild);
  }
  viewport.addEventListener("scroll", update, { passive: true });
  update();
  return () => {
    items.disconnect();
    sizes.disconnect();
    viewport.removeEventListener("scroll", update);
  };
}

/** The day of the separator last scrolled to `viewport`'s top, as the one floating there names it. */
function dayAtTop(viewport: HTMLElement) {
  const separators = [...viewport.querySelectorAll<HTMLElement>("[data-day]")].map((item) => ({
    label: item.dataset.day ?? "",
    top: item.getBoundingClientRect().top,
  }));
  // Half a pixel's leeway, for a separator a fractional scroll leaves just under the top.
  return dayAbove(separators, viewport.getBoundingClientRect().top + 0.5);
}

/**
 * How far the linked message's ring sits from the middle of its run, as the
 * margin that has the scroller center the ring and not the run, which a long
 * run would leave outside the viewport.
 */
function ringOffset(viewport: HTMLElement, runId: string) {
  const run = viewport
    .querySelector(`[data-message-id="${CSS.escape(runId)}"]`)
    ?.getBoundingClientRect();
  const ring = viewport.querySelector('[data-slot="message-ring"]')?.getBoundingClientRect();
  if (!run || !ring) {
    return 0;
  }
  return run.top - ring.top + (run.height - ring.height) / 2;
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
  patients: Patient[];
  highlighted: string | undefined;
}) {
  if (row.kind === "withdrawn") {
    const { reply } = row.item;
    // Where the reply would have gone, as WhatsApp shows a deleted message, without its words.
    return (
      <MessageScrollerItem>
        <MessageGroup>
          <ChatMessage
            sender={{ kind: "member", name: reply.writer }}
            pending
            footer={{ time: messageClock(reply.withdrawnAt), status: null }}
          >
            <span className="text-muted-foreground flex items-center gap-1.5">
              <BanIcon className="size-4" aria-hidden />
              Respuesta retirada
            </span>
          </ChatMessage>
        </MessageGroup>
      </MessageScrollerItem>
    );
  }
  return (
    <MessageScrollerItem messageId={row.id}>
      <MessageGroup>
        {row.items.map((item, index) => (
          <ChatRunItem
            key={itemKey(item)}
            item={item}
            footer={index === row.items.length - 1 ? runFooter(item) : undefined}
            {...shown}
          />
        ))}
      </MessageGroup>
    </MessageScrollerItem>
  );
}

/** The footer a run's last item carries for the run: its time, and its status, which every item of the run shares. */
function runFooter(item: RunItem): RunFooter {
  return { time: messageClock(item.at), status: statusOf(item) };
}

/** One item of a run: a stored message, the queued reopen template, or a late reply. */
function ChatRunItem({
  item,
  footer,
  ...shown
}: {
  item: RunItem;
  footer: RunFooter | undefined;
  conversationId: string;
  now: number;
  optOuts: ShownOptOut[];
  patients: Patient[];
  highlighted: string | undefined;
}) {
  if (item.kind === "lateReply") {
    return <LateReplyMessage reply={item.reply} footer={footer} />;
  }
  if (item.kind === "reopen") {
    return (
      <ChatMessage sender={{ kind: "assistant", name: "Asistente" }} pending footer={footer}>
        {item.reopen.text}
      </ChatMessage>
    );
  }
  return <InboxChatMessage message={item.message} footer={footer} {...shown} />;
}
