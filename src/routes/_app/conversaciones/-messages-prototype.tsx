import { BotIcon, SmartphoneIcon, UserIcon } from "lucide-react";
import { Fragment, useState } from "react";
import type { ReactNode } from "react";

import { Bubble, BubbleContent, BubbleReactions } from "#/components/ui/bubble.tsx";
import { Card, CardFooter } from "#/components/ui/card.tsx";
import {
  Message,
  MessageAvatar,
  MessageContent,
  MessageFooter,
  MessageGroup,
  MessageHeader,
} from "#/components/ui/message.tsx";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
  useMessageScrollerScrollable,
  useMessageScrollerVisibility,
} from "#/components/ui/message-scroller.tsx";
import { formatDayHeading, practiceTimeZone } from "#/lib/dates.ts";
import type { InboxMessage } from "#/organization/inbox.ts";

import {
  byDay,
  dayLabel,
  messageClock,
  messageSender,
  messageText,
} from "#/routes/_app/conversaciones/-labels.ts";
import { MessageMediaControl } from "#/routes/_app/conversaciones/-media.tsx";
import { MessageStatus } from "#/routes/_app/conversaciones/-messages.tsx";

// PROTOTYPE (#605), never merged: the conversation on shadcn's `message`,
// `bubble` and `message-scroller` (variant B), Leo's pick over today's
// WhatsApp bubbles. A run of messages from one sender is a
// `MessageGroup`: its sender heads the first, its avatar sits by the last
// (the patient's initials, `user` for a member, `bot` for the assistant),
// and each closes with its time and status. The chat scrolls with no bar,
// fading at an edge with more past it, and the day of the first message in
// view floats at its top. Late replies, opt-outs and the reopen
// template are not drawn here.

const minute = 60_000;
const day = 24 * 60 * minute;

/** Made-up earlier messages, ten days, three days and one day back, so a short conversation scrolls through every kind of day label. */
export function exampleHistory(before: number): InboxMessage[] {
  const lines: [daysBack: number, InboxMessage["direction"], sentBy: string | null, string][] = [
    [10, "incoming", null, "Hola, buen día. Quería sacar un turno para una limpieza."],
    [
      10,
      "outgoing",
      null,
      "¡Hola! Con gusto. ¿Te queda bien el martes a las 10:00 con la Dra. Laura Prueba?",
    ],
    [10, "incoming", null, "El martes no puedo, ¿hay algo el miércoles?"],
    [10, "outgoing", null, "El miércoles tengo a las 9:30 y a las 16:00."],
    [10, "outgoing", null, "¿Cuál preferís?"],
    [10, "incoming", null, "A las 16:00 está perfecto."],
    [
      3,
      "outgoing",
      null,
      "Hola Marta, te recordamos tu turno de mañana a las 16:00 con la Dra. Laura Prueba.",
    ],
    [3, "incoming", null, "Gracias. ¿Tengo que llevar algo?"],
    [3, "incoming", null, "¿Y cuánto sale si no tengo cobertura para esto?"],
    [3, "outgoing", "Rita Prueba", "Hola Marta, soy Rita de recepción."],
    [
      3,
      "outgoing",
      "Rita Prueba",
      "Traé tu credencial y el DNI. La limpieza particular sale $45.000.",
    ],
    [3, "incoming", null, "Bárbaro, gracias Rita."],
    [1, "incoming", null, "Una consulta, ¿tienen estacionamiento?"],
    [
      1,
      "outgoing",
      null,
      "No tenemos estacionamiento propio, pero hay uno a media cuadra sobre la misma calle.",
    ],
  ];
  return lines.map(([daysBack, direction, sentBy, text], index) => ({
    id: `ejemplo-historial-${index}`,
    direction,
    sentAt: before - daysBack * day + index * 3 * minute,
    type: "text",
    text,
    status: direction === "outgoing" ? "read" : null,
    judgement: null,
    sentBy,
    fromPhone: false,
    edited: false,
    deleted: false,
    media: null,
    reaction: index === 5 ? "👍" : null,
  }));
}

/** The words without the bold signature a member's reply carried (`*Rita Prueba*` on its first line). */
export function withoutSignature(message: InboxMessage): InboxMessage {
  const signature = message.sentBy === null ? null : `*${message.sentBy}*\n`;
  return signature !== null && message.text?.startsWith(signature)
    ? { ...message, text: message.text.slice(signature.length) }
    : message;
}

const calendarDay = new Intl.DateTimeFormat("en-CA", { timeZone: practiceTimeZone });

/** The floating day: `Hoy`, `Ayer`, the weekday within the last week (`Jueves`), else the date. */
function floatingDayLabel(at: number, now: number) {
  const label = dayLabel(at, now);
  if (label === "Hoy" || label === "Ayer") {
    return label;
  }
  const withinWeek = [2, 3, 4, 5, 6].some(
    (back) => calendarDay.format(now - back * day) === calendarDay.format(at),
  );
  if (!withinWeek) {
    return label;
  }
  // `formatDayHeading` writes `Jueves 10 de diciembre`: its first word is the weekday.
  return formatDayHeading(at, practiceTimeZone).split(" ")[0] ?? label;
}

/** Who sent the message, as one run of a group: the patient, a member, the phone, a template or the assistant. */
function senderKey(message: InboxMessage) {
  if (message.direction === "incoming") {
    return "patient";
  }
  return `${message.type === "template"}-${message.fromPhone}-${message.sentBy ?? ""}`;
}

/** `messages` split where the sender changes. */
function runs(messages: InboxMessage[]) {
  const all: InboxMessage[][] = [];
  for (const message of messages) {
    const last = all.at(-1);
    if (last?.[0] && senderKey(last[0]) === senderKey(message)) {
      last.push(message);
    } else {
      all.push([message]);
    }
  }
  return all;
}

function initials(name: string | null) {
  if (name === null) {
    return null;
  }
  return name
    .split(/\s+/)
    .filter((word) => word !== "")
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? "")
    .join("");
}

/** The avatar beside the last message of a run: the patient's initials, or who sent an outgoing one. */
function Avatar(props: { message: InboxMessage; patientName: string | null }) {
  const { message } = props;
  let content: ReactNode;
  if (message.direction === "incoming") {
    content = initials(props.patientName) ?? <UserIcon className="size-4" aria-hidden />;
  } else if (message.fromPhone) {
    content = <SmartphoneIcon className="size-4" aria-hidden />;
  } else if (message.sentBy !== null) {
    content = <UserIcon className="size-4" aria-hidden />;
  } else {
    content = <BotIcon className="size-4" aria-hidden />;
  }
  return <MessageAvatar className="size-8">{content}</MessageAvatar>;
}

function ShadcnMessage(props: {
  message: InboxMessage;
  conversationId: string;
  patientName: string | null;
  now: number;
  first: boolean;
  last: boolean;
}) {
  const message = withoutSignature(props.message);
  const outgoing = message.direction === "outgoing";
  const sender = messageSender(message);
  const { media } = message;
  return (
    <Message align={outgoing ? "end" : "start"}>
      {props.last ? (
        <Avatar message={message} patientName={props.patientName} />
      ) : (
        <div className="size-8 shrink-0" />
      )}
      <MessageContent>
        {props.first && outgoing && sender !== "Asistente" && (
          <MessageHeader>{sender}</MessageHeader>
        )}
        <Bubble variant={outgoing ? "default" : "muted"} align={outgoing ? "end" : "start"}>
          <BubbleContent className="whitespace-pre-wrap">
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
          </BubbleContent>
          {message.reaction && (
            <BubbleReactions align={outgoing ? "start" : "end"}>
              <span role="img" aria-label={`Reacción del paciente: ${message.reaction}`}>
                {message.reaction}
              </span>
            </BubbleReactions>
          )}
        </Bubble>
        <MessageFooter>
          <span className="flex items-center gap-1">
            {message.edited && !message.deleted && "Editado · "}
            {messageClock(message.sentAt)}
            <MessageStatus message={message} />
          </span>
        </MessageFooter>
      </MessageContent>
    </Message>
  );
}

/** The scroller's viewport, faded at an edge past which messages are hidden, under the day of the first message in view. */
function ChatViewport(props: { messages: InboxMessage[]; now: number; children: ReactNode }) {
  const scrollable = useMessageScrollerScrollable();
  const { visibleMessageIds } = useMessageScrollerVisibility();
  const first = props.messages.find((message) => visibleMessageIds.includes(message.id));
  return (
    <>
      <MessageScrollerViewport
        aria-label="Mensajes"
        className="no-scrollbar"
        data-hidden-above={scrollable.start || undefined}
        data-hidden-below={scrollable.end || undefined}
      >
        {props.children}
      </MessageScrollerViewport>
      {scrollable.start && first && (
        <p className="bg-card text-muted-foreground absolute top-2 left-1/2 z-10 -translate-x-1/2 rounded-md px-2 py-1 text-xs shadow-xs">
          {floatingDayLabel(first.sentAt, props.now)}
        </p>
      )}
    </>
  );
}

/** The chat: a card as tall as the screen allows that scrolls inside, opening at the newest message, with `after` (the reply box) under it. */
export function ShadcnChat(props: {
  conversationId: string;
  messages: InboxMessage[];
  patientName: string | null;
  after: ReactNode;
}) {
  const [now] = useState(() => Date.now());
  return (
    // oxlint-disable-next-line shadcn/no-arbitrary-values -- PROTOTYPE (#605): the screen less the top bar and the page's padding; the build bounds the layout instead.
    <Card className="h-160 lg:h-[calc(100svh-7rem)]">
      <div className="min-h-0 flex-1 overflow-hidden px-4">
        <MessageScrollerProvider defaultScrollPosition="end">
          <MessageScroller>
            <ChatViewport messages={props.messages} now={now}>
              <MessageScrollerContent>
                {byDay(props.messages, (message) => message.sentAt, now).map((one, index) => (
                  <Fragment key={`${index}-${one.label}`}>
                    <MessageScrollerItem className="flex justify-center">
                      <p className="text-muted-foreground text-xs">
                        {one.items[0] ? floatingDayLabel(one.items[0].sentAt, now) : one.label}
                      </p>
                    </MessageScrollerItem>
                    {/* The scroller tracks its content's direct children, so a run is one item, named by its first message. */}
                    {runs(one.items).map((run) => (
                      <MessageScrollerItem key={run[0]?.id} messageId={run[0]?.id}>
                        <MessageGroup>
                          {run.map((message, at) => (
                            <ShadcnMessage
                              key={message.id}
                              message={message}
                              conversationId={props.conversationId}
                              patientName={props.patientName}
                              now={now}
                              first={at === 0}
                              last={at === run.length - 1}
                            />
                          ))}
                        </MessageGroup>
                      </MessageScrollerItem>
                    ))}
                  </Fragment>
                ))}
              </MessageScrollerContent>
            </ChatViewport>
            <MessageScrollerButton aria-label="Ir al último mensaje" />
          </MessageScroller>
        </MessageScrollerProvider>
      </div>
      <CardFooter>
        <div className="w-full">{props.after}</div>
      </CardFooter>
    </Card>
  );
}
