import { MessageStatus } from "#/components/ui/chat-message.tsx";
import type { MessageState } from "#/components/ui/chat-message.tsx";
import type { WhatsappMessageStatus } from "#/lib/whatsapp-messages.ts";

/**
 * An outgoing message's status as the chat shows it: Meta's, or one not sent yet (queued, or a late
 * reply waiting for the patient), or a late reply that never went or whose send Meta may have taken
 * but never answered.
 */
export type ShownStatus =
  | WhatsappMessageStatus
  | "queued"
  | "waiting"
  | "notDelivered"
  | "unconfirmed";

const looks: Record<ShownStatus, { state: MessageState; label: string; hint?: string }> = {
  queued: { state: "waiting", label: "Pendiente" },
  waiting: { state: "waiting", label: "En espera: sale cuando el paciente responda" },
  sent: { state: "sent", label: "Enviado" },
  delivered: { state: "delivered", label: "Entregado" },
  read: { state: "read", label: "Leído" },
  failed: { state: "failed", label: "No enviado" },
  notDelivered: {
    state: "failed",
    label: "No enviado",
    hint: "El paciente no respondió a tiempo, o no le pudimos escribir",
  },
  unconfirmed: {
    state: "unconfirmed",
    label: "Sin confirmar",
    hint: "Fijate si el paciente lo recibió antes de enviarlo de nuevo",
  },
};

/** The status as WhatsApp's ticks; `isShort` in a list's row. */
export const MessageStatusIcon = (props: { status: ShownStatus; isShort?: boolean }) => (
  <MessageStatus {...looks[props.status]} isShort={props.isShort} />
);
