import { useState } from "react";

import { Alert, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { ConfirmDialog } from "#/components/ui/confirm-dialog.tsx";
import { ReplyBox } from "#/components/ui/reply-box.tsx";
import { useNow } from "#/hooks/use-now.ts";
import { maxReplyLength } from "#/lib/conversation-holds.ts";
import { useInboxMemory } from "#/routes/_app/conversaciones/-inbox-memory.tsx";
import type { OpenConversation } from "#/routes/_app/conversaciones/-inbox-queries.ts";
import { sendsSuggestion, takenFrom, windowOpenAt } from "#/routes/_app/conversaciones/-labels.ts";
import type { Suggestion } from "#/routes/_app/conversaciones/-labels.ts";
import { useInboxAction } from "#/routes/_app/conversaciones/-messages.tsx";
import { replyToConversation } from "#/server/inbox.functions.ts";

const refusals = {
  unauthenticated: "Tu sesión terminó. Ingresá de nuevo.",
  forbidden: "Solo el personal puede responder conversaciones.",
  mustChangePassword: "Elegí una contraseña nueva para continuar.",
  invalidInput: "Escribí la respuesta.",
  notFound: "No encontramos esa conversación, o no te la derivaron.",
  replySending:
    "Otra respuesta a esta conversación se está enviando. Probá de nuevo en un momento.",
  heldByOther:
    "Otra persona tomó la conversación mientras escribías. Volvé a enviar para responder en su lugar.",
  noReopenTemplate:
    "La ventana de conversación está cerrada y la plantilla Reabrir la conversación no está aprobada: un administrador la envía desde las plantillas de WhatsApp.",
  cannotReopen:
    "La ventana de conversación está cerrada y no podemos reabrirla: el número no es de ningún paciente que acepte WhatsApp.",
  notConnected: "El número de WhatsApp no está conectado.",
  numberHeld: "Meta limitó el número por ahora: probá más tarde.",
  sendFailed: "WhatsApp no aceptó el mensaje. Probá de nuevo.",
  sendUnconfirmed:
    "WhatsApp no confirmó si el mensaje salió, y puede haberle llegado al paciente: escribilo de nuevo solo si hace falta.",
};

/**
 * The reply's box, always under the chat. Sending takes the conversation over with the reply, in one
 * call, after asking when someone else holds it. A held reply the reader may send is its suggestion.
 * Once the window closed, which it says, the reply waits behind the reopen template until the patient
 * answers.
 */
export function ConversationReply(props: {
  open: OpenConversation;
  suggestion: Suggestion | null;
  /** A reply went: the chat shows it. */
  onSent: () => void;
}) {
  const { open, suggestion } = props;
  const { id: conversationId } = open.conversation;
  const { drafts, setDraft, sending, setSending, addSentSuggestion } = useInboxMemory();
  const text = drafts.get(conversationId) ?? "";
  const { run } = useInboxAction(refusals);
  const [isAsking, setAsking] = useState(false);
  const holder = takenFrom(open.hold);
  const isWindowOpen = windowOpenAt(open.window, useNow(30_000));

  async function send(takeOver: boolean) {
    setSending(conversationId, true);
    try {
      await sendReply(takeOver);
    } finally {
      setSending(conversationId, false);
    }
  }

  async function sendReply(takeOver: boolean) {
    let isUnconfirmed = false;
    const isSent = await run("reply-to-conversation", async () => {
      const result = await replyToConversation({ data: { conversationId, text, takeOver } });
      isUnconfirmed = !result.ok && result.reason === "sendUnconfirmed";
      return result;
    });
    // A reply that may have gone leaves the box, so Send does not offer it again; what was written
    // meanwhile stays.
    if (isSent || isUnconfirmed) {
      setDraft(conversationId, (last) => (last === text ? "" : last));
      if (suggestion !== null && sendsSuggestion(text, suggestion.text)) {
        addSentSuggestion(suggestion);
      }
    }
    if (isSent) {
      props.onSent();
    }
  }

  return (
    <div className="flex flex-col gap-2 p-3 pt-0">
      {!isWindowOpen && (
        <Alert variant="info" role="status">
          <AlertTitle>La ventana de conversación está cerrada</AlertTitle>
          <AlertDescription>
            Si respondés, le enviamos una plantilla al paciente, y tu respuesta sale cuando
            conteste.
          </AlertDescription>
        </Alert>
      )}
      <ReplyBox
        text={text}
        onTextChange={(next) => setDraft(conversationId, () => next)}
        maxLength={maxReplyLength}
        suggestion={suggestion?.text}
        isSending={sending.has(conversationId)}
        sendConfirm="Le manda la respuesta al paciente"
        onSend={() => {
          if (holder === null) {
            void send(false);
          } else {
            setAsking(true);
          }
        }}
      />
      <ConfirmDialog
        open={isAsking}
        onOpenChange={setAsking}
        title="¿Responder en lugar de quien tiene la conversación?"
        description={`La conversación la tiene ${holder ?? "otra persona"}. Si respondés, pasa a vos.`}
        confirmLabel="Responder"
        destructive={false}
        agentConfirm="Le manda la respuesta al paciente"
        onConfirm={() => send(true)}
      />
    </div>
  );
}
