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
  MessageHeader,
} from "#/components/ui/message.tsx";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "#/components/ui/message-scroller.tsx";
import type { InboxMessage } from "#/organization/inbox.ts";

import {
  byDay,
  messageClock,
  messageSender,
  messageText,
} from "#/routes/_app/conversaciones/-labels.ts";
import { MessageMediaControl } from "#/routes/_app/conversaciones/-media.tsx";
import { MessageStatus } from "#/routes/_app/conversaciones/-messages.tsx";

// PROTOTYPE (#605), never merged: the conversation on shadcn's `message`,
// `bubble` and `message-scroller` (variant B), against today's WhatsApp
// bubbles (variant A). Whoever wrote an outgoing message heads it, its time
// and status close it, and an avatar marks its side: the patient's initials,
// `user` for a member, `bot` for the assistant. Late replies, opt-outs and
// the reopen template are not drawn here.

const minute = 60_000;

/** Made-up earlier messages, a day back, so a short conversation is long enough to scroll. */
export function exampleHistory(now: number): InboxMessage[] {
  const start = now - 26 * 60 * minute;
  const lines: [InboxMessage["direction"], string | null, string][] = [
    ["incoming", null, "Hola, buen día. Quería sacar un turno para una limpieza."],
    [
      "outgoing",
      null,
      "¡Hola! Con gusto. ¿Te queda bien el martes a las 10:00 con la Dra. Laura Prueba?",
    ],
    ["incoming", null, "El martes no puedo, ¿hay algo el miércoles?"],
    ["outgoing", null, "El miércoles tengo a las 9:30 y a las 16:00. ¿Cuál preferís?"],
    ["incoming", null, "A las 16:00 está perfecto."],
    [
      "outgoing",
      null,
      "Listo, te reservé el miércoles a las 16:00 con la Dra. Laura Prueba. Te mandamos un recordatorio el día anterior.",
    ],
    ["incoming", null, "Gracias. ¿Tengo que llevar algo?"],
    ["outgoing", null, "Solo tu credencial de la obra social y el DNI."],
    ["incoming", null, "Perfecto. Otra cosa: ¿cuánto sale si no tengo cobertura para esto?"],
    [
      "outgoing",
      "Rita Prueba",
      "Hola Marta, soy Rita de recepción. La limpieza particular sale $45.000.",
    ],
    ["incoming", null, "Bárbaro, gracias Rita."],
    ["outgoing", "Rita Prueba", "¡De nada! Cualquier cosa nos escribís por acá."],
    ["incoming", null, "Una última consulta, ¿tienen estacionamiento?"],
    [
      "outgoing",
      null,
      "No tenemos estacionamiento propio, pero hay uno a media cuadra sobre la misma calle.",
    ],
  ];
  return lines.map(([direction, sentBy, text], index) => ({
    id: `ejemplo-historial-${index}`,
    direction,
    sentAt: start + index * 7 * minute,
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

function initials(name: string | null) {
  if (name === null) {
    return null;
  }
  const letters = name
    .split(/\s+/)
    .filter((word) => word !== "")
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? "");
  return letters.join("");
}

/** The avatar beside a message: the patient's initials, or who sent an outgoing one. */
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
}) {
  const message = withoutSignature(props.message);
  const outgoing = message.direction === "outgoing";
  const sender = messageSender(message);
  const { media } = message;
  return (
    <Message align={outgoing ? "end" : "start"}>
      <Avatar message={message} patientName={props.patientName} />
      <MessageContent>
        {outgoing && sender !== "Asistente" && <MessageHeader>{sender}</MessageHeader>}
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

/** Variant B's chat: a card of fixed height that scrolls inside, opening at the newest message, with `after` (the reply box) under it. */
export function ShadcnChat(props: {
  conversationId: string;
  messages: InboxMessage[];
  patientName: string | null;
  after: ReactNode;
}) {
  const [now] = useState(() => Date.now());
  return (
    <Card className="h-160">
      <div className="min-h-0 flex-1 overflow-hidden px-4">
        <MessageScrollerProvider defaultScrollPosition="end">
          <MessageScroller>
            <MessageScrollerViewport aria-label="Mensajes">
              <MessageScrollerContent>
                {byDay(props.messages, (message) => message.sentAt, now).map((day, index) => (
                  <Fragment key={`${index}-${day.label}`}>
                    <MessageScrollerItem>
                      <p className="text-muted-foreground text-center text-xs">{day.label}</p>
                    </MessageScrollerItem>
                    {day.items.map((message) => (
                      <MessageScrollerItem key={message.id} messageId={message.id}>
                        <ShadcnMessage
                          message={message}
                          conversationId={props.conversationId}
                          patientName={props.patientName}
                          now={now}
                        />
                      </MessageScrollerItem>
                    ))}
                  </Fragment>
                ))}
              </MessageScrollerContent>
            </MessageScrollerViewport>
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
