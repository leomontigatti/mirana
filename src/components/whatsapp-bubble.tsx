import { cn } from "cn";
import type { ReactNode } from "react";

/**
 * A stretch of a WhatsApp chat as the patient's phone shows it: the messages
 * the organization sends, each a `WhatsappBubble`, and the patient's, each a
 * `PatientBubble`, on the chat's background. The inbox's conversation is
 * shadcn's `message` instead (`src/routes/_app/conversaciones/-chat.tsx`).
 */
export function WhatsappChat(props: { label: string; children: ReactNode }) {
  return (
    <div
      role="group"
      aria-label={props.label}
      className="bg-sidebar flex flex-col gap-1 rounded-lg p-3"
    >
      {props.children}
    </div>
  );
}

/** One message the organization sends, in WhatsApp's own outgoing green, with its line breaks kept as WhatsApp keeps them. */
export function WhatsappBubble(props: { children: ReactNode }) {
  return (
    <ChatBubbleShape className="bg-whatsapp-outgoing text-foreground self-end rounded-tr-none">
      {props.children}
    </ChatBubbleShape>
  );
}

/** One message from the patient, on the other side of the chat. */
export function PatientBubble(props: { children: ReactNode }) {
  return (
    <ChatBubbleShape className="bg-card text-card-foreground self-start rounded-tl-none">
      {props.children}
    </ChatBubbleShape>
  );
}

function ChatBubbleShape(props: { className: string; children: ReactNode }) {
  return (
    <div
      className={cn("relative max-w-md rounded-lg px-3 py-2 text-sm shadow-xs", props.className)}
    >
      <p className="wrap-break-word whitespace-pre-wrap">{props.children}</p>
    </div>
  );
}

/**
 * A quick-reply button of the message above it, as WhatsApp shows it under an
 * outgoing message: a row of its own, its label in the link colour.
 */
export function WhatsappReplyButton(props: { children: ReactNode }) {
  return (
    <p className="bg-whatsapp-outgoing text-whatsapp-link w-full max-w-md self-end rounded-lg px-3 py-2 text-center text-sm font-medium shadow-xs">
      {props.children}
    </p>
  );
}
