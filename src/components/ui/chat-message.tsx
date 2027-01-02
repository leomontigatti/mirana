import { cn } from "cn";
import {
  BanIcon,
  CheckCheckIcon,
  CheckIcon,
  CircleAlertIcon,
  ClockIcon,
  TriangleAlertIcon,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cloneElement } from "react";
import type { ComponentType, ReactNode } from "react";

import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";

/** `theirs` is the contact's, on the left; `ours`, on the right. */
export type Side = "ours" | "theirs";

/** One sender's messages in a row, with one line below them all. */
export const MessageRun = (props: {
  side: Side;
  /** On our side, who sent them. */
  sender?: { icon: ComponentType<{ className?: string }>; name: string };
  isEdited?: boolean;
  time: string;
  /** On our side, a `MessageStatus`. */
  status?: ReactNode;
  children: ReactNode;
}) => (
  <div className={cn("flex flex-col gap-2", props.side === "ours" ? "items-end" : "items-start")}>
    {props.children}
    <div
      className={cn(
        "flex max-w-full flex-wrap items-center gap-x-1 px-3 text-xs font-medium text-muted-foreground",
        props.side === "ours" && "justify-end",
      )}
    >
      {props.sender && (
        <>
          <span aria-hidden="true" className="contents">
            <props.sender.icon className="size-4 shrink-0" />
          </span>
          <span className="min-w-0 truncate">{props.sender.name}</span>
          <span aria-hidden="true">·</span>
        </>
      )}
      {props.isEdited && "Editado "}
      {props.time}
      {props.status}
    </div>
  </div>
);

/** A bubble's colours: `isWaiting` is for what has not gone yet. */
export const bubbleTone = (side: Side, isWaiting = false) => {
  if (isWaiting) {
    return "border-border bg-background text-foreground";
  }
  return side === "ours" ? "bg-primary text-primary-foreground" : "bg-muted";
};

/** What was said. `isWaiting` is for what has not gone yet. */
export const Bubble = (props: { side: Side; isWaiting?: boolean; children: ReactNode }) => (
  <div
    data-chat-part=""
    className={cn(
      "w-fit max-w-4/5 min-w-0 rounded-xl border border-transparent px-3 py-2 text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap",
      bubbleTone(props.side, props.isWaiting),
    )}
  >
    {props.children}
  </div>
);

/** Where a message was, such as `Mensaje eliminado`: nothing of what it said. */
export const RemovedMessage = ({ children }: { children: ReactNode }) => (
  <div
    data-chat-part=""
    className="flex w-fit max-w-4/5 items-center gap-1.5 rounded-xl border px-3 py-2 text-sm leading-relaxed text-muted-foreground"
  >
    <BanIcon aria-hidden="true" className="size-4 shrink-0" />
    {children}
  </div>
);

/** On the lower edge of the message before it: text, a photo or a voice note. */
export const Reactions = ({ emojis }: { emojis: readonly string[] }) => (
  <span
    role="img"
    aria-label={`Reacción: ${emojis.join(" ")}`}
    className="relative mx-3 -mt-4 rounded-full bg-muted px-1.5 py-0.5 text-sm ring-3 ring-background"
  >
    {emojis.join(" ")}
  </span>
);

export type MessageState = "waiting" | "sent" | "delivered" | "read" | "failed" | "unconfirmed";

const looks: Record<MessageState, { icon: LucideIcon; tone: string }> = {
  waiting: { icon: ClockIcon, tone: "" },
  sent: { icon: CheckIcon, tone: "" },
  delivered: { icon: CheckCheckIcon, tone: "" },
  read: { icon: CheckCheckIcon, tone: "text-sky-600 dark:text-sky-400" },
  failed: { icon: CircleAlertIcon, tone: "text-destructive" },
  unconfirmed: { icon: TriangleAlertIcon, tone: "text-warning-foreground" },
};

/**
 * What became of our message, as WhatsApp's ticks. In the chat a tooltip says it, and one that
 * failed or may have is written out, its tooltip being the `hint` of what to do; `isShort`, for a
 * list's row, only a screen reader hears it.
 */
export function MessageStatus(props: {
  state: MessageState;
  label: string;
  hint?: string;
  isShort?: boolean;
}) {
  const { state, label, hint, isShort = false } = props;
  const { icon: Icon, tone } = looks[state];
  const isWritten = !isShort && (state === "failed" || state === "unconfirmed");
  const className = cn(
    "inline-flex shrink-0 items-center gap-1 rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
    tone,
  );
  const mark = (
    <>
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      {isWritten && label}
    </>
  );
  const tip = isWritten ? hint : label;
  // A screen reader hears the hint too: what is written alone says nothing of it.
  const name = isWritten && hint !== undefined ? `${label}. ${hint}` : label;
  const root = (
    <span
      role={isWritten ? "note" : "img"}
      aria-label={name}
      // Its advice is nowhere else, so the keyboard gets there; a tick is no stop on the way.
      tabIndex={isWritten && hint !== undefined ? 0 : undefined}
      className={className}
    />
  );
  if (isShort || tip === undefined) {
    return cloneElement(root, undefined, mark);
  }
  return (
    <Tooltip>
      <TooltipTrigger render={root}>{mark}</TooltipTrigger>
      <TooltipContent>{tip}</TooltipContent>
    </Tooltip>
  );
}
