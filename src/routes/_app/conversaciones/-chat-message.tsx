import { BotIcon, SmartphoneIcon, UserIcon } from "lucide-react";
import { cn } from "cn";
import type { ReactNode } from "react";

import { Bubble, BubbleContent, BubbleReactions } from "#/components/ui/bubble.tsx";
import {
  Message,
  MessageAvatar,
  MessageContent,
  MessageFooter,
  MessageHeader,
} from "#/components/ui/message.tsx";
import type { InboxMessage } from "#/organization/inbox.ts";
import type { ShownOptOut } from "#/organization/opt-out-holds.ts";

import { messageClock, messageSender, messageText } from "#/routes/_app/conversaciones/-labels.ts";
import { MessageMediaControl } from "#/routes/_app/conversaciones/-media.tsx";
import { MessageStatus } from "#/routes/_app/conversaciones/-messages.tsx";
import { OptOutRows } from "#/routes/_app/conversaciones/-opt-outs.tsx";

// One message of a run in the chat (`-chat.tsx`), on shadcn's `message` and
// `bubble`: the patient's on the left in a muted bubble, the clinic's on the
// right in the primary one. The run's first names who sent it (none for the
// patient's or the assistant's), its last has the sender's avatar beside it,
// and each closes with its time and status. What the patient never reads
// sits under it, outside the bubble.

/** Who a run's avatar stands for. */
type AvatarKind = "patient" | "member" | "phone" | "assistant";

/** Where a message sits in its run, and whose avatar the run shows. */
export interface RunPlace {
  first: boolean;
  last: boolean;
  patientInitials: string | null;
}

export function ChatMessage(props: {
  outgoing: boolean;
  /** The run's sender, above its first message; `null` for the patient and the assistant. */
  sender: string | null;
  avatar: AvatarKind;
  place: RunPlace;
  /** One that has not gone yet: a queued template, a reply waiting for the patient. */
  pending?: boolean;
  /** The message a link pointed at. */
  highlighted?: boolean;
  /** Its time and status, under the bubble. */
  footer: ReactNode;
  reaction?: string | null;
  /** What the patient never reads, under it. */
  under?: ReactNode;
  children: ReactNode;
}) {
  const { outgoing, place } = props;
  const align = outgoing ? "end" : "start";
  return (
    <>
      <Message align={align}>
        <RunAvatar kind={props.avatar} place={place} />
        <MessageContent>
          {place.first && props.sender !== null && <MessageHeader>{props.sender}</MessageHeader>}
          <Ringed ringed={props.highlighted === true}>
            <Bubble variant={bubbleVariant(outgoing, props.pending === true)} align={align}>
              <BubbleContent className="whitespace-pre-wrap">{props.children}</BubbleContent>
              <Reaction emoji={props.reaction ?? null} outgoing={outgoing} />
            </Bubble>
          </Ringed>
          <MessageFooter>
            <span className="flex items-center gap-1">{props.footer}</span>
          </MessageFooter>
        </MessageContent>
      </Message>
      {props.under && <UnderMessage outgoing={outgoing}>{props.under}</UnderMessage>}
    </>
  );
}

/** The patient's on the muted bubble, the clinic's on the primary one, and what has not gone yet on the outline one. */
function bubbleVariant(outgoing: boolean, pending: boolean) {
  if (pending) {
    return "outline";
  }
  return outgoing ? "default" : "muted";
}

/** The patient's reaction, on the bubble's lower edge toward the chat's middle. */
function Reaction(props: { emoji: string | null; outgoing: boolean }) {
  if (props.emoji === null) {
    return null;
  }
  return (
    <BubbleReactions align={props.outgoing ? "start" : "end"}>
      <span role="img" aria-label={`Reacción del paciente: ${props.emoji}`}>
        {props.emoji}
      </span>
    </BubbleReactions>
  );
}

/** The sender's avatar beside a run's last message; the column it keeps beside the others. */
function RunAvatar(props: { kind: AvatarKind; place: RunPlace }) {
  if (!props.place.last) {
    return <div className="size-8 shrink-0" />;
  }
  return <SenderAvatar kind={props.kind} initials={props.place.patientInitials} />;
}

/** The bubble, ringed when a link pointed at its message; it keeps its slot, so it lines up as the bubble does. */
function Ringed(props: { ringed: boolean; children: ReactNode }) {
  if (!props.ringed) {
    return props.children;
  }
  return (
    <div
      data-slot="message-ring"
      className="ring-primary ring-offset-card w-fit max-w-4/5 rounded-xl ring-2 ring-offset-2 *:max-w-full"
    >
      {props.children}
    </div>
  );
}

/** What sits under a message, outside its bubble, lined up with it past the avatar's column. */
function UnderMessage(props: { outgoing: boolean; children: ReactNode }) {
  return (
    <div
      className={cn(
        "flex flex-col gap-1",
        props.outgoing ? "items-end pr-10 text-right" : "items-start pl-10",
      )}
    >
      {props.children}
    </div>
  );
}

/** The avatar beside a run's last message: the patient's initials, or who sent the clinic's. */
function SenderAvatar(props: { kind: AvatarKind; initials: string | null }) {
  let content: ReactNode = <UserIcon className="size-4" aria-hidden />;
  if (props.kind === "patient" && props.initials !== null) {
    content = props.initials;
  } else if (props.kind === "phone") {
    content = <SmartphoneIcon className="size-4" aria-hidden />;
  } else if (props.kind === "assistant") {
    content = <BotIcon className="size-4" aria-hidden />;
  }
  return <MessageAvatar className="size-8">{content}</MessageAvatar>;
}

/** A message the inbox stores: its words or what stands for them, its media, and an opt-out's decision under it. */
export function InboxChatMessage(props: {
  message: InboxMessage;
  place: RunPlace;
  conversationId: string;
  now: number;
  optOuts: ShownOptOut[];
  highlighted: string | undefined;
}) {
  const { message } = props;
  const outgoing = message.direction === "outgoing";
  const sender = messageSender(message);
  const { media } = message;
  const under = props.optOuts.filter((one) => one.messageId === message.id);
  return (
    <ChatMessage
      outgoing={outgoing}
      sender={sender === "Asistente" ? null : sender}
      avatar={avatarOf(message)}
      place={props.place}
      highlighted={props.highlighted === message.id}
      reaction={message.reaction}
      footer={
        <>
          {message.edited && !message.deleted && "Editado · "}
          {messageClock(message.sentAt)}
          <MessageStatus message={message} />
        </>
      }
      under={under.length > 0 && <OptOutRows optOuts={under} />}
    >
      {messageText(message)}
      {media && (
        <div className="mt-2">
          <MessageMediaControl
            conversationId={props.conversationId}
            message={{ ...message, media }}
            now={props.now}
          />
        </div>
      )}
    </ChatMessage>
  );
}

function avatarOf(message: InboxMessage): AvatarKind {
  if (message.direction === "incoming") {
    return "patient";
  }
  if (message.fromPhone) {
    return "phone";
  }
  return message.sentBy === null ? "assistant" : "member";
}
