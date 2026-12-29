import { BotIcon, DotIcon, UserIcon } from "lucide-react";
import { cn } from "cn";
import type { ReactNode } from "react";

import { Bubble, BubbleContent, BubbleReactions } from "#/components/shadcn/bubble.tsx";
import { Message, MessageContent, MessageFooter } from "#/components/shadcn/message.tsx";
import { WhatsappIcon } from "#/components/whatsapp-icon.tsx";
import { WhatsappStatus } from "#/components/whatsapp-status.tsx";
import type { ShownStatus } from "#/components/whatsapp-status.tsx";
import type { ConversationSummary, InboxMessage } from "#/organization/inbox.ts";
import type { ShownOptOut } from "#/organization/opt-out-holds.ts";

import { clinicSender, messageText } from "#/routes/_app/conversaciones/-labels.ts";
import type { ClinicSender } from "#/routes/_app/conversaciones/-labels.ts";
import { MessageMediaControl } from "#/routes/_app/conversaciones/-media.tsx";
import { OptOutRows } from "#/routes/_app/conversaciones/-opt-outs.tsx";

// One message of a run in the chat (`-chat.tsx`), on shadcn's `message` and
// `bubble`: the patient's on the left in a muted bubble, the clinic's on the
// right in the primary one. Under a run's last, the run's footer: its time,
// and on the clinic's side, first who sent it, by icon and name, and after it
// its status. What the patient never reads sits under each, outside the bubble.

const senderIcons = { member: UserIcon, phone: WhatsappIcon, assistant: BotIcon };

export function ChatMessage(props: {
  /** Who sent it from the clinic; `null` for the patient's. */
  sender: ClinicSender | null;
  /** One that has not gone: a queued template, a reply waiting for the patient or withdrawn. */
  pending?: boolean;
  /** The message a link pointed at. */
  highlighted?: boolean;
  /** The run's footer, on its last message alone: its time, and an outgoing run's status. */
  footer?: RunFooter;
  /** Said in its footer, or in one of its own within a run. */
  edited?: boolean;
  reaction?: string | null;
  /** What the patient never reads, under it. */
  under?: ReactNode;
  children: ReactNode;
}) {
  const outgoing = props.sender !== null;
  const align = outgoing ? "end" : "start";
  return (
    <>
      <Message align={align}>
        <MessageContent>
          <Ringed ringed={props.highlighted === true}>
            <Bubble variant={bubbleVariant(outgoing, props.pending === true)} align={align}>
              <BubbleContent className="whitespace-pre-wrap">{props.children}</BubbleContent>
              <Reaction emoji={props.reaction ?? null} outgoing={outgoing} />
            </Bubble>
          </Ringed>
          <ChatMessageFooter
            sender={props.sender}
            footer={props.footer}
            edited={props.edited === true}
          />
        </MessageContent>
      </Message>
      {props.under && <UnderMessage outgoing={outgoing}>{props.under}</UnderMessage>}
    </>
  );
}

/** A run's footer, on its last message: when it went, and how it went. */
export interface RunFooter {
  time: string;
  status: ShownStatus | null;
}

/** The run's footer on its last message; on another, `Editado` alone when it was edited, or nothing. */
function ChatMessageFooter(props: {
  sender: ClinicSender | null;
  footer: RunFooter | undefined;
  edited: boolean;
}) {
  const { footer } = props;
  if (footer === undefined) {
    return props.edited && <MessageFooter>Editado</MessageFooter>;
  }
  return (
    <MessageFooter>
      <span className="flex min-w-0 items-center gap-1">
        <SentBy sender={props.sender} />
        {props.edited && "Editado "}
        {footer.time}
        {footer.status && <WhatsappStatus status={footer.status} />}
      </span>
    </MessageFooter>
  );
}

/** Who sent a clinic message, before its time: their icon, their name and a dot. */
function SentBy(props: { sender: ClinicSender | null }) {
  if (props.sender === null) {
    return null;
  }
  const Icon = senderIcons[props.sender.kind];
  return (
    <>
      <Icon className="size-4 shrink-0" aria-hidden />
      <span className="min-w-0 wrap-anywhere">{props.sender.name}</span>
      <DotIcon className="size-4 shrink-0" aria-hidden />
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

/** What sits under a message, outside its bubble, on its side of the chat. */
function UnderMessage(props: { outgoing: boolean; children: ReactNode }) {
  return (
    <div
      className={cn("flex flex-col gap-1", props.outgoing ? "items-end text-right" : "items-start")}
    >
      {props.children}
    </div>
  );
}

/** A message the inbox stores: its words or what stands for them, its media, and an opt-out's decision under it. */
export function InboxChatMessage(props: {
  message: InboxMessage;
  conversationId: string;
  now: number;
  optOuts: ShownOptOut[];
  patients: ConversationSummary["patients"];
  highlighted: string | undefined;
  footer: RunFooter | undefined;
}) {
  const { message } = props;
  const { media } = message;
  const under = props.optOuts.filter((one) => one.messageId === message.id);
  return (
    <ChatMessage
      sender={clinicSender(message)}
      highlighted={props.highlighted === message.id}
      reaction={message.reaction}
      footer={props.footer}
      edited={message.edited && !message.deleted}
      under={under.length > 0 && <OptOutRows optOuts={under} patients={props.patients} />}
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
