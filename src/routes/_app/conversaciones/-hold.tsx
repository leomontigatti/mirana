import { ArrowRightToLineIcon, BotIcon, HandIcon, SendIcon } from "lucide-react";
import { useState } from "react";
import type { FormEvent } from "react";

import { ConfirmDialog } from "#/components/confirm-dialog.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Field, FieldDescription } from "#/components/ui/field.tsx";
import { InputGroup, InputGroupTextarea } from "#/components/ui/input-group.tsx";
import { Kbd } from "#/components/ui/kbd.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { useNow } from "#/hooks/use-now.ts";
import { maxReplyLength } from "#/lib/conversation-holds.ts";
import type { ConversationHold, ConversationWindow } from "#/organization/inbox.ts";
import { replyToConversation, returnConversation } from "#/server/inbox.functions.ts";

import { holdLabel, takenFrom, windowOpenAt } from "#/routes/_app/conversaciones/-labels.ts";
import { useInboxAction } from "#/routes/_app/conversaciones/-messages.tsx";

// Who answers the conversation: the assistant, the member holding it, or the
// practice's phone, in the "Detalles" column, where its holder or anyone
// while the phone holds it gives it back. The reply's box is always under the
// chat: replying takes the conversation over, after asking when someone else
// holds it. A held reply the reader may send is its suggestion, which Tab puts
// in. After the window closed the reply waits behind the reopen template
// until the patient answers.

const refusals = {
  unauthenticated: "Tu sesión terminó. Ingresá de nuevo.",
  forbidden: "Solo el personal puede responder conversaciones.",
  mustChangePassword: "Elegí una contraseña nueva para continuar.",
  invalidInput: "Escribí la respuesta.",
  notFound: "No encontramos esa conversación, o no te la derivaron.",
  notHolding: "Otra persona tomó la conversación, o volvió al asistente. Recargá la página.",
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

/** What the assistant does while `hold` stands, and how the reader takes the conversation. */
function assistantWhile(hold: ConversationHold | null) {
  if (hold === null) {
    return "Contesta todo menos los temas derivados. Respondé para tomar la conversación.";
  }
  return hold.mine
    ? "El asistente no contesta mientras la tenés."
    : "El asistente no contesta mientras alguien la tiene. Respondé para tomarla.";
}

/** Who answers the conversation, what that means for the assistant, and giving it back. */
export function WhoAnswers(props: { conversationId: string; hold: ConversationHold | null }) {
  const { hold } = props;
  const action = useInboxAction(refusals);
  const data = { conversationId: props.conversationId };
  return (
    <>
      <p className="flex items-center gap-2 font-medium">
        {hold === null ? (
          <BotIcon className="size-4" aria-hidden />
        ) : (
          <HandIcon className="size-4" aria-hidden />
        )}
        {holdLabel(hold)}
      </p>
      <p className="text-muted-foreground">{assistantWhile(hold)}</p>
      {(hold?.mine || hold?.fromPhone) && (
        <div>
          <Button
            variant="outline"
            disabled={action.running}
            onClick={() =>
              void action.run("return-conversation", () => returnConversation({ data }))
            }
          >
            {action.running ? (
              <Spinner data-icon="inline-start" aria-hidden />
            ) : (
              <BotIcon data-icon="inline-start" aria-hidden />
            )}
            Devolver al asistente
          </Button>
        </div>
      )}
    </>
  );
}

/**
 * The reply's box, always shown. Sending takes the conversation over with the
 * reply, in one call, after asking when someone else holds it. The suggestion
 * shows as ghost text in the empty box, with the Tab key after its last word.
 */
export function ReplyBox(props: {
  conversationId: string;
  hold: ConversationHold | null;
  window: ConversationWindow;
  /** A held reply the reader may send; `null` when none. */
  suggestion: string | null;
  /** What the member typed and has not sent, kept by the page: it outlives the box, which a link into the chat remounts. */
  unsent: string;
  onUnsent: (text: string) => void;
  /** A reply went: the chat shows it. */
  onSent: () => void;
}) {
  const { running, run } = useInboxAction(refusals);
  const open = windowOpenAt(props.window, useNow(30_000));
  const [text, setText] = useState(props.unsent);
  // The suggestion just sent stays out of the box until the page reloads without it.
  const [used, setUsed] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const suggestion = props.suggestion !== used ? props.suggestion : null;
  const holder = takenFrom(props.hold);

  function change(next: string) {
    setText(next);
    props.onUnsent(next);
  }

  async function send(takeOver: boolean) {
    let unconfirmed = false;
    const sent = await run("reply-to-conversation", async () => {
      const result = await replyToConversation({
        data: { conversationId: props.conversationId, text, takeOver },
      });
      unconfirmed = !result.ok && result.reason === "sendUnconfirmed";
      return result;
    });
    // A reply that may have gone leaves the box, so Send does not offer it again.
    if (sent || unconfirmed) {
      change("");
      if (text === props.suggestion) {
        setUsed(text);
      }
    }
    if (sent) {
      props.onSent();
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (holder === null) {
      void send(false);
    } else {
      setAsking(true);
    }
  }

  return (
    <form method="post" noValidate className="w-full" onSubmit={submit}>
      <Field>
        <div className="flex items-end gap-2">
          <InputGroup className="h-auto">
            <ReplyText text={text} suggestion={suggestion} described={!open} onChange={change} />
          </InputGroup>
          <Button
            type="submit"
            size="icon"
            aria-label="Enviar"
            disabled={running || text.trim() === ""}
          >
            {running ? <Spinner aria-hidden /> : <SendIcon aria-hidden />}
          </Button>
        </div>
        {!open && (
          <FieldDescription id="reply-hint">
            La ventana de conversación está cerrada: le enviamos al paciente una plantilla para
            reabrirla, y tu respuesta le llega cuando conteste.
          </FieldDescription>
        )}
      </Field>
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title="¿Responder en lugar de quien tiene la conversación?"
        description={`La conversación la tiene ${holder ?? "otra persona"}. Si respondés, pasa a vos.`}
        confirmLabel="Responder"
        destructive={false}
        onConfirm={() => void send(true)}
      />
    </form>
  );
}

/** The reply's text, with the suggestion as ghost text while it is empty, which Tab puts in. */
function ReplyText(props: {
  text: string;
  suggestion: string | null;
  /** Whether the closed window's hint describes it. */
  described: boolean;
  onChange: (text: string) => void;
}) {
  const { suggestion } = props;
  const showSuggestion = props.text === "" && suggestion !== null;
  // The ghost suggestion and the box share one grid cell: the box grows to the suggestion's height, and the Tab key follows its last word.
  return (
    <div className="grid min-w-0 flex-1">
      {showSuggestion && (
        <p
          aria-hidden
          className="text-muted-foreground pointer-events-none col-start-1 row-start-1 px-2.5 py-2 text-sm whitespace-pre-wrap"
        >
          {suggestion}{" "}
          <Kbd variant="outline">
            <ArrowRightToLineIcon aria-hidden />
            Tab
          </Kbd>
        </p>
      )}
      <InputGroupTextarea
        id="reply"
        name="reply"
        rows={1}
        className="col-start-1 row-start-1"
        aria-label="Respuesta"
        aria-describedby={props.described ? "reply-hint" : undefined}
        value={props.text}
        maxLength={maxReplyLength}
        placeholder={showSuggestion ? undefined : "Escribí una respuesta"}
        onChange={(event) => props.onChange(event.target.value)}
        // oxlint-disable-next-line ui/no-key-handler -- Tab puts the suggestion in: an exception Leo made in #605's pick (docs/agents/style-guide.md).
        onKeyDown={(event) => {
          if (event.key === "Tab" && !event.shiftKey && showSuggestion) {
            event.preventDefault();
            props.onChange(suggestion);
          }
        }}
      />
    </div>
  );
}
