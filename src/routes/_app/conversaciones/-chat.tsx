import { BotIcon, UserIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Bubble, MessageRun, Reactions, RemovedMessage } from "#/components/ui/chat-message.tsx";
import { Chat, ChatItem, ChatMessage } from "#/components/ui/chat.tsx";
import { WhatsappIcon } from "#/components/whatsapp-icon.tsx";
import type { InboxMessage } from "#/organization/inbox.ts";
import {
  chatDays,
  chatItems,
  itemKey,
  statusOf,
} from "#/routes/_app/conversaciones/-chat-items.ts";
import type { ChatRow, RunItem } from "#/routes/_app/conversaciones/-chat-items.ts";
import type { OpenConversation } from "#/routes/_app/conversaciones/-inbox-queries.ts";
import {
  clinicSender,
  deletedText,
  hasOwnWords,
  messageClock,
  messageText,
} from "#/routes/_app/conversaciones/-labels.ts";
import type { ClinicSender } from "#/routes/_app/conversaciones/-labels.ts";
import { WithdrawReply } from "#/routes/_app/conversaciones/-late-replies.tsx";
import { MessageMediaControl } from "#/routes/_app/conversaciones/-media.tsx";
import { MessageStatusIcon } from "#/routes/_app/conversaciones/-message-status.tsx";
import { OptOutRows } from "#/routes/_app/conversaciones/-opt-outs.tsx";

// The conversation as a chat: by day, oldest first, each run of one sender's items over one footer
// (`-chat-items.ts`), what has not gone yet where the patient will get it, and where a waiting reply
// was withdrawn, a line saying so without its words.

export function ConversationChat(props: {
  open: OpenConversation;
  /** The message a link pointed at, such as an opt-out's notification. */
  linked: string | undefined;
  footer: (showNewest: () => void) => ReactNode;
}) {
  const { open, linked } = props;
  const items = chatItems(open);
  return (
    <Chat
      messages={items.map((item) => ({
        id: itemKey(item),
        fromMe: item.kind !== "message" || item.message.direction === "outgoing",
      }))}
      openAt={linked}
      footer={props.footer}
    >
      {chatDays(items, open.readAt).flatMap((day) =>
        day.rows.map((row, index) => (
          <ChatItem
            key={row.kind === "run" ? row.id : itemKey(row.item)}
            day={index === 0 ? day.label : undefined}
          >
            <Row row={row} open={open} linked={linked} />
          </ChatItem>
        )),
      )}
    </Chat>
  );
}

const senderIcons = { member: UserIcon, phone: WhatsappIcon, assistant: BotIcon };

const shownSender = ({ kind, name }: ClinicSender) => ({ icon: senderIcons[kind], name });

/** One row of a day: a run of one sender's items, or a withdrawn reply's line. */
function Row(props: { row: ChatRow; open: OpenConversation; linked: string | undefined }) {
  const { row } = props;
  if (row.kind === "withdrawn") {
    const { reply } = row.item;
    return (
      <MessageRun
        side="ours"
        sender={shownSender({ kind: "member", name: reply.writer })}
        time={messageClock(reply.withdrawnAt)}
      >
        <ChatMessage id={itemKey(row.item)} side="ours">
          <RemovedMessage>Respuesta retirada</RemovedMessage>
        </ChatMessage>
      </MessageRun>
    );
  }
  const last = row.items.at(-1);
  if (!last) {
    return null;
  }
  const sender = senderOf(last);
  const status = statusOf(last);
  const said = new Set(row.items.map((item) => item.kind === "message" && item.message.id));
  const optOuts = props.open.optOuts.filter((one) => said.has(one.messageId));
  const run = (
    <MessageRun
      side={sender ? "ours" : "theirs"}
      sender={sender ? shownSender(sender) : undefined}
      isEdited={last.kind === "message" && last.message.edited && !last.message.deleted}
      time={messageClock(last.at)}
      status={status && <MessageStatusIcon status={status} />}
    >
      {row.items.map((item) => (
        <Item key={itemKey(item)} item={item} open={props.open} linked={props.linked} />
      ))}
    </MessageRun>
  );
  return optOuts.length === 0 ? (
    run
  ) : (
    <div className="flex flex-col gap-2">
      {run}
      <OptOutRows optOuts={optOuts} patients={props.open.conversation.patients} />
    </div>
  );
}

function senderOf(item: RunItem): ClinicSender | null {
  switch (item.kind) {
    case "message":
      return clinicSender(item.message);
    case "reopen":
      return { kind: "assistant", name: "Asistente" };
    case "lateReply":
      return { kind: "member", name: item.reply.writer };
  }
}

/** One item of a run: a stored message, the queued reopen template, or a late reply. */
function Item(props: { item: RunItem; open: OpenConversation; linked: string | undefined }) {
  const { item, open } = props;
  if (item.kind === "reopen") {
    return (
      <ChatMessage id={itemKey(item)} side="ours">
        <Bubble side="ours" isWaiting>
          {item.reopen.text}
        </Bubble>
      </ChatMessage>
    );
  }
  if (item.kind === "lateReply") {
    const isWaiting = item.reply.state === "waiting";
    return (
      <ChatMessage id={itemKey(item)} side="ours">
        <Bubble side="ours" isWaiting={isWaiting}>
          {item.reply.text}
        </Bubble>
        {isWaiting && item.reply.mine && <WithdrawReply lateReplyId={item.reply.id} />}
      </ChatMessage>
    );
  }
  const { message } = item;
  const side = message.direction === "incoming" ? "theirs" : "ours";
  return (
    // The id a link names, not the item's key.
    <ChatMessage id={message.id} side={side} isMarked={props.linked === message.id}>
      {message.deleted ? (
        <RemovedMessage>{deletedText}</RemovedMessage>
      ) : (
        <>
          <Said message={message} open={open} />
          {message.reaction !== null && <Reactions emojis={[message.reaction]} />}
        </>
      )}
    </ChatMessage>
  );
}

/** What a message says: its media, with words of its own if it has them, or its words. */
function Said({ message, open }: { message: InboxMessage; open: OpenConversation }) {
  const { media } = message;
  return (
    <>
      {media && (
        <MessageMediaControl
          conversationId={open.conversation.id}
          message={{ ...message, media }}
          now={open.readAt}
        />
      )}
      {(!media || hasOwnWords(message, open.readAt)) && (
        <Bubble side={message.direction === "incoming" ? "theirs" : "ours"}>
          {messageText(message)}
        </Bubble>
      )}
    </>
  );
}
