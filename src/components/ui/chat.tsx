import { cn } from "cn";
import { ArrowDownIcon } from "lucide-react";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

import { Badge } from "#/components/ui/badge.tsx";
import { Button } from "#/components/ui/button.tsx";
import type { Side } from "#/components/ui/chat-message.tsx";
import { IconTooltip } from "#/components/ui/icon-tooltip.tsx";

// The messages of a conversation: it opens at the newest and follows it, unless the reader went
// up. Then what they read stays put, whatever arrives below, loads above or changes size.

/** This close to the end, in pixels, is at the end. */
const endSlack = 8;

interface Place {
  above: boolean;
  below: boolean;
  /** The day of what is at the top, once its own separator went past it. */
  day: string | null;
}

const topOf = (element: Element) => element.getBoundingClientRect().top;

function placeOf(viewport: HTMLElement): Place {
  const top = topOf(viewport) + 0.5;
  const passed = [...viewport.querySelectorAll<HTMLElement>("[data-chat-day]")].filter(
    (day) => topOf(day) <= top,
  );
  return {
    above: viewport.scrollTop > 1,
    below: viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop > endSlack,
    day: passed.at(-1)?.dataset["chatDay"] ?? null,
  };
}

/** What the reader's place is kept by, and how far it is from the top. */
interface Anchor {
  /** A part that starts in view: one that starts above may still grow over it, as a photo that loads. */
  part: Element;
  offset: number;
  /** Its message, whose parts React makes anew when its run is split. */
  id: string | undefined;
  messageOffset: number;
}

function anchorOf(viewport: HTMLElement): Anchor | null {
  const { top, bottom } = viewport.getBoundingClientRect();
  const parts = [...viewport.querySelectorAll("[data-chat-part]")];
  const part =
    parts.find((one) => topOf(one) >= top && topOf(one) < bottom) ??
    parts.findLast((one) => topOf(one) < top);
  if (!part) {
    return null;
  }
  const message = part.closest<HTMLElement>("[data-chat-message]");
  return {
    part,
    offset: topOf(part) - top,
    id: message?.dataset["chatMessage"],
    messageOffset: topOf(message ?? part) - top,
  };
}

/** How far what the reader was at has moved; null when it is gone. */
function movedBy(viewport: HTMLElement, { part, offset, id, messageOffset }: Anchor) {
  if (part.isConnected) {
    return topOf(part) - topOf(viewport) - offset;
  }
  const again = viewport.querySelector(`[data-chat-message="${CSS.escape(id ?? "")}"]`);
  return again ? topOf(again) - topOf(viewport) - messageOffset : null;
}

/** Puts a message in the middle of the view; false when it is not there. */
function centreOn(viewport: HTMLElement, id: number | string) {
  const message = viewport.querySelector(`[data-chat-message="${CSS.escape(String(id))}"]`);
  if (!message) {
    return false;
  }
  const { top, height } = message.getBoundingClientRect();
  // One taller than the view starts at its top.
  const room = Math.max(0, (viewport.clientHeight - height) / 2);
  viewport.scrollTop += top - topOf(viewport) - room;
  return true;
}

function useScrollPlace(children: ReactNode, openAt: number | string | undefined) {
  const viewport = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const isFollowing = useRef(true);
  /** The message to open at, until it opened. */
  const opening = useRef(openAt);
  /** Kept where it is as the rest changes, while not following. */
  const anchor = useRef<Anchor>(null);
  /** On its way to the newest, not there yet. */
  const isJumping = useRef(false);
  const lastTop = useRef(0);
  /** Null until the newest is in view, as in what a server sends. */
  const [place, setPlace] = useState<Place | null>(null);

  const look = useCallback((element: HTMLElement) => {
    const next = placeOf(element);
    setPlace((last) =>
      last?.above === next.above && last.below === next.below && last.day === next.day
        ? last
        : next,
    );
    return next;
  }, []);

  const jump = useCallback((element: HTMLElement) => {
    const isStill = matchMedia("(prefers-reduced-motion: reduce)").matches;
    isJumping.current = !isStill;
    element.scrollTo({ top: element.scrollHeight, behavior: isStill ? "auto" : "smooth" });
  }, []);

  const hold = useCallback(() => {
    const element = viewport.current;
    if (!element) {
      return;
    }
    if (opening.current !== undefined && centreOn(element, opening.current)) {
      isFollowing.current = !placeOf(element).below;
      anchor.current = anchorOf(element);
    } else if (!isFollowing.current) {
      if (anchor.current) {
        element.scrollTop += movedBy(element, anchor.current) ?? 0;
      }
      anchor.current = anchorOf(element);
    } else if (isJumping.current) {
      // The end moved on the way there.
      jump(element);
    } else {
      element.scrollTop = element.scrollHeight;
    }
    opening.current = undefined;
    lastTop.current = element.scrollTop;
    look(element);
  }, [look, jump]);

  // Before the browser paints, so nothing is seen to jump.
  useLayoutEffect(hold, [hold, children]);
  useEffect(() => {
    // What changes size by itself: a photo that loads, the reply box as it grows, the window.
    const sizes = new ResizeObserver(hold);
    for (const { current } of [viewport, content]) {
      if (current) {
        sizes.observe(current);
      }
    }
    return () => sizes.disconnect();
  }, [hold]);

  return {
    viewport,
    content,
    place,
    onScroll() {
      const element = viewport.current;
      if (!element) {
        return;
      }
      const wentUp = element.scrollTop < lastTop.current - 1;
      lastTop.current = element.scrollTop;
      const { below } = look(element);
      if (!below || wentUp) {
        isJumping.current = false;
      }
      // Following ends only by going up: what arrives makes the end further by itself.
      if (!below) {
        isFollowing.current = true;
      } else if (wentUp) {
        isFollowing.current = false;
      }
      if (!isFollowing.current) {
        anchor.current = anchorOf(element);
      }
    },
    scrollToNewest() {
      isFollowing.current = true;
      if (viewport.current) {
        jump(viewport.current);
      }
    },
  };
}

/** What a chat has to know of a message, to count and announce those that arrive. */
interface Arriving {
  id: number | string;
  fromMe: boolean;
}

interface Shown {
  messages: readonly Arriving[];
  /** Whether older ones could still load: if not, one above them all has just arrived. */
  hasEarlier: boolean;
}

/**
 * The contact's messages that were not there before, but for the older ones that loaded above. One
 * may come before the last: a reply of ours that has not gone yet stays at the end.
 */
function arrivedSince(last: Shown, messages: readonly Arriving[]) {
  const known = new Set(last.messages.map(({ id }) => id));
  const first = last.hasEarlier ? messages.findIndex(({ id }) => known.has(id)) : 0;
  return first === -1
    ? []
    : messages.slice(first).filter(({ id, fromMe }) => !fromMe && !known.has(id));
}

/** How many arrived while the reader was further up, and the last to arrive while they were not. */
function useArrivals({ messages, hasEarlier }: Shown, isAway: boolean) {
  const [last, setLast] = useState<Shown>({ messages, hasEarlier });
  const [unseen, setUnseen] = useState(0);
  const [heard, setHeard] = useState<Arriving["id"] | null>(null);
  if (last.messages !== messages) {
    const arrived = arrivedSince(last, messages);
    setLast({ messages, hasEarlier });
    if (isAway) {
      setUnseen(unseen + arrived.length);
      setHeard(null);
    } else {
      setHeard(arrived.at(-1)?.id ?? heard);
    }
  }
  if (!isAway && unseen !== 0) {
    setUnseen(0);
  }
  return { unseen: isAway ? unseen : 0, heard };
}

export function Chat(props: {
  /** Every message, oldest first: the contact's that arrive are counted and announced. */
  messages: readonly Arriving[];
  /**
   * The message to open at, such as the one a link names, in place of the newest. Read once: `key`
   * the chat by it for another link to go there.
   */
  openAt?: number | string;
  /** The button that brings the earlier messages, above the oldest; nothing once all are here. */
  before?: ReactNode;
  /** `ChatItem`s, oldest first. */
  children: ReactNode;
  /** The reply box, told how to show what it sent. */
  footer: (scrollToNewest: () => void) => ReactNode;
}) {
  const { viewport, content, place, onScroll, scrollToNewest } = useScrollPlace(
    props.children,
    props.openAt,
  );
  const { unseen, heard } = useArrivals(
    { messages: props.messages, hasEarlier: Boolean(props.before) },
    place?.below ?? false,
  );
  const label = "Ir al último mensaje";
  // What a router's scroll restoration knows it by: a place kept for another chat, or for this one
  // before something arrived, is not put back over the newest or the linked message.
  const restorationId = `${useId()}:${props.messages.at(-1)?.id ?? ""}`;
  return (
    <>
      <div className="relative min-h-0 flex-1">
        <div
          ref={viewport}
          role="region"
          aria-label="Mensajes"
          tabIndex={0}
          data-scroll-restoration-id={restorationId}
          onScroll={onScroll}
          className={cn(
            "size-full overflow-y-auto overscroll-contain outline-none [overflow-anchor:none] [scrollbar-width:none] focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset",
            place === null && "invisible",
          )}
        >
          <div ref={content} className="flex flex-col gap-6 px-4 py-6">
            {props.before}
            {props.children}
          </div>
        </div>
        {place?.above && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0">
            {place.day !== null && (
              <div className="bg-background px-4 pt-2">
                <DayLine label={place.day} />
              </div>
            )}
            <div className="h-6 bg-linear-to-b from-background to-transparent" />
          </div>
        )}
        {place?.below && (
          <>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-6 bg-linear-to-t from-background to-transparent"
            />
            <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center">
              <IconTooltip
                label={label}
                render={
                  <Button
                    variant="outline"
                    size={unseen > 0 ? "default" : "icon"}
                    className="pointer-events-auto rounded-full shadow-sm dark:bg-background"
                    aria-label={label}
                    onClick={scrollToNewest}
                  />
                }
              >
                <ArrowDownIcon aria-hidden="true" />
                {unseen > 0 && <Badge variant="primary">{unseen}</Badge>}
              </IconTooltip>
            </div>
          </>
        )}
        <p role="status" className="sr-only">
          {unseen > 0 && (unseen === 1 ? "1 mensaje nuevo" : `${unseen} mensajes nuevos`)}
          {/* Keyed, so the same words are said again for the next one. */}
          {unseen === 0 && heard !== null && <span key={heard}>Mensaje nuevo</span>}
        </p>
      </div>
      {props.footer(scrollToNewest)}
    </>
  );
}

/** One sender's run of messages; `day` starts a new day. */
export const ChatItem = (props: { day?: string; children: ReactNode }) => (
  <div className="flex min-w-0 flex-col gap-6">
    {props.day !== undefined && (
      <div data-chat-day={props.day}>
        <DayLine label={props.day} />
      </div>
    )}
    {props.children}
  </div>
);

/** One message of a run, with all it brings: its words, a photo, reactions. */
export const ChatMessage = (props: {
  id: number | string;
  side: Side;
  /** The one a link names: ringed. */
  isMarked?: boolean;
  children: ReactNode;
}) => (
  <div
    data-chat-message={props.id}
    className={cn(
      "flex w-full min-w-0 flex-col gap-2",
      props.isMarked &&
        "*:data-chat-part:ring-2 *:data-chat-part:ring-primary *:data-chat-part:ring-offset-2 *:data-chat-part:ring-offset-background",
      props.side === "ours" ? "items-end" : "items-start",
    )}
  >
    {props.children}
  </div>
);

const DayLine = ({ label }: { label: string }) => (
  <p className="flex items-center gap-3 text-sm text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">
    {label}
  </p>
);
