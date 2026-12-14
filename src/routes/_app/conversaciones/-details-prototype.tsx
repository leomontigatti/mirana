import {
  ArrowRightToLineIcon,
  BotIcon,
  CheckIcon,
  EllipsisIcon,
  ForwardIcon,
  HandIcon,
  SendIcon,
  Trash2Icon,
} from "lucide-react";
import { useState } from "react";
import type { FormEvent, ReactNode } from "react";

import { ConfirmDialog } from "#/components/confirm-dialog.tsx";
import { Badge } from "#/components/ui/badge.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { Field } from "#/components/ui/field.tsx";
import { InputGroup, InputGroupTextarea } from "#/components/ui/input-group.tsx";
import { Kbd } from "#/components/ui/kbd.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { useNow } from "#/hooks/use-now.ts";
import { maxReplyLength } from "#/lib/conversation-holds.ts";
import { handoffReasonLabel } from "#/lib/handoff-copy.ts";
import type { HeldReplyCheck } from "#/lib/handoffs.ts";
import type { OpenHandoff } from "#/organization/handoff-inbox.ts";
import type { ConversationHold, ConversationWindow } from "#/organization/inbox.ts";
import {
  replyToConversation,
  returnConversation,
  takeOverConversation,
} from "#/server/inbox.functions.ts";

import { useHoldAction } from "#/routes/_app/conversaciones/-hold.tsx";
import { holdLabel } from "#/routes/_app/conversaciones/-labels.ts";

// PROTOTYPE (#605), never merged: a "Detalles" column beside the chat that
// gathers the assistant's state on a conversation (who answers, the window,
// each open handoff with its held reply), with "resolver" instead of
// "cerrar"; and a reply box always shown, where sending takes the
// conversation over, and the assistant's suggestion (or a held reply) shows
// as ghost text that Tab puts in. Replying and giving back are the real
// actions; resolving, passing and dropping are stubs on the page's state. A
// conversation with no open handoff shows two made-up ones, and the
// assistant's suggestion is made up.

export const variants = [{ key: "B", name: "Mensajes shadcn" }] as const;

/** Stand-ins for a conversation with no open handoff: a toothache held on the way to Juan, and a photo with reception. */
export function exampleHandoffs(conversationId: string): OpenHandoff[] {
  const base = {
    conversationId,
    phone: null,
    username: null,
    patients: [],
    createdAt: Date.now() - 40 * 60_000,
    lastPatientMessage: null,
    mayAnswer: true,
    mayUseHeldReply: true,
  };
  return [
    {
      ...base,
      id: "ejemplo-clinica",
      reason: "heldReply",
      forPractitioner: true,
      media: [],
      recipients: ["Juan Prueba"],
      mayPass: false,
      heldReply:
        "Ese dolor puede ser una caries profunda. Te recomiendo tomar ibuprofeno cada 8 horas hasta el turno.",
      heldBecause: "clinical",
    },
    {
      ...base,
      id: "ejemplo-foto",
      reason: "media",
      forPractitioner: false,
      media: ["image"],
      recipients: ["Rita Prueba"],
      mayPass: true,
      heldReply: null,
      heldBecause: null,
    },
  ];
}

/** The made-up suggestion of the assistant when no held reply is the reader's to use. */
export const exampleSuggestion =
  "Hola, gracias por escribir. Ya le avisamos al profesional y te respondemos a la brevedad.";

/** The stubbed handoff actions; each changes only the page's state. */
export interface HandoffStubs {
  resolve: (handoffId: string) => void;
  pass: (handoffId: string) => void;
  drop: (handoffId: string) => void;
  /** A person's reply reached the patient: every handoff the reader may answer ends. */
  answered: () => void;
}

export interface DetailsProps {
  conversationId: string;
  hold: ConversationHold | null;
  window: ConversationWindow;
  handoffs: OpenHandoff[];
  stubs: HandoffStubs;
}

const names = new Intl.ListFormat("es", { type: "conjunction" });

/** Why a held reply was held, after `Retuvo una respuesta:`. */
const heldBecause: Record<HeldReplyCheck, string> = {
  clinical: "habla de algo clínico o de otro paciente. Solo un profesional puede enviarla.",
  internals: "nombra algo interno del asistente. Revisala antes de enviarla.",
  announcedHandoff: "le avisa al paciente que derivó la conversación. Revisala antes de enviarla.",
};

function reasonOf(handoff: OpenHandoff) {
  return handoffReasonLabel(handoff.reason, handoff.media);
}

function NewBadge() {
  return <Badge variant="warning">Nuevo</Badge>;
}

/** The held reply the reader may send, which the reply box suggests; `null` when none. */
export function usableHeldReply(handoffs: OpenHandoff[]) {
  return handoffs.find((handoff) => handoff.heldReply !== null && handoff.mayUseHeldReply)
    ?.heldReply;
}

function SectionLabel({ children }: { children: ReactNode }) {
  return <p className="text-muted-foreground text-xs font-medium">{children}</p>;
}

/** Who answers: the assistant, or who holds the conversation; replying takes it, and its holder gives it back. */
function WhoAnswers(props: { conversationId: string; hold: ConversationHold | null }) {
  const { hold } = props;
  const action = useHoldAction();
  const data = { conversationId: props.conversationId };
  let says: string;
  if (hold === null) {
    says = "Contesta todo menos los temas derivados. Respondé para tomar la conversación.";
  } else if (hold.mine) {
    says = "El asistente no contesta mientras la tenés.";
  } else {
    says = "El asistente no contesta mientras alguien la tiene. Respondé para tomarla.";
  }
  return (
    <section aria-label="Quién responde" className="flex flex-col gap-2">
      <SectionLabel>Quién responde</SectionLabel>
      <p className="flex items-center gap-2 font-medium">
        {hold === null ? (
          <BotIcon className="size-4" aria-hidden />
        ) : (
          <HandIcon className="size-4" aria-hidden />
        )}
        {holdLabel(hold)}
      </p>
      <p className="text-muted-foreground">{says}</p>
      {(hold?.mine || hold?.fromPhone) && (
        <div>
          <Button
            variant="outline"
            disabled={action.running}
            onClick={() =>
              void action.run("return-conversation", () => returnConversation({ data }))
            }
          >
            <BotIcon data-icon="inline-start" aria-hidden />
            Devolver al asistente
          </Button>
        </div>
      )}
    </section>
  );
}

/** How long the window stays open: `Quedan 21h 40m`. */
function timeLeft(closesAt: number, now: number) {
  const minutes = Math.max(0, Math.floor((closesAt - now) / 60_000));
  return `Quedan ${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

/** The conversation window, as a badge: open and how long it stays so, or closed. */
function WindowSection({ window }: { window: ConversationWindow }) {
  const now = useNow(30_000);
  const { open, closesAt } = window;
  return (
    <section aria-label="Ventana de conversación" className="flex flex-col gap-2">
      <SectionLabel>Ventana de conversación</SectionLabel>
      <div>
        {open && closesAt !== null ? (
          <Badge variant="success">Abierta · {timeLeft(closesAt, now)}</Badge>
        ) : (
          <Badge variant="secondary">Cerrada</Badge>
        )}
      </div>
    </section>
  );
}

/** One open handoff: why, to whom, why it holds a reply, and its actions in a menu. */
function HandoffItem(props: { handoff: OpenHandoff; stubs: HandoffStubs }) {
  const { handoff, stubs } = props;
  const [resolving, setResolving] = useState(false);
  const [passing, setPassing] = useState(false);
  const [dropping, setDropping] = useState(false);
  const recipients =
    handoff.recipients.length > 0 ? names.format(handoff.recipients) : "nadie todavía";
  const held = handoff.heldReply !== null;
  return (
    <article className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <span className="font-medium">{reasonOf(handoff)}</span>
        {handoff.forPractitioner && <Badge variant="info">Clínica</Badge>}
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                className="ml-auto"
                aria-label={`Acciones de «${reasonOf(handoff)}»`}
              />
            }
          >
            <EllipsisIcon aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-auto">
            {handoff.mayAnswer && (
              <DropdownMenuItem onClick={() => setResolving(true)}>
                <CheckIcon />
                Marcar como resuelta
              </DropdownMenuItem>
            )}
            {handoff.mayPass && (
              <DropdownMenuItem onClick={() => setPassing(true)}>
                <ForwardIcon />
                Pasar al profesional
              </DropdownMenuItem>
            )}
            {held && (
              <DropdownMenuItem variant="destructive" onClick={() => setDropping(true)}>
                <Trash2Icon />
                Descartar respuesta retenida
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <p className="text-muted-foreground">Derivada a {recipients}</p>
      {held && handoff.heldBecause && (
        <p className="text-muted-foreground">
          Retuvo una respuesta: {heldBecause[handoff.heldBecause]}
        </p>
      )}
      {held && !handoff.mayUseHeldReply && (
        <p className="bg-muted/50 mt-1 rounded-lg p-3 whitespace-pre-wrap">{handoff.heldReply}</p>
      )}
      <ConfirmDialog
        open={resolving}
        onOpenChange={setResolving}
        title="¿Marcar la derivación como resuelta?"
        description={`Usalo cuando no queda nada que contestarle al paciente. El asistente vuelve a contestar sobre «${reasonOf(handoff)}».`}
        confirmLabel="Marcar como resuelta"
        destructive={false}
        onConfirm={() => stubs.resolve(handoff.id)}
      />
      <ConfirmDialog
        open={passing}
        onOpenChange={setPassing}
        title="¿Pasar la derivación al profesional?"
        description="Le llega al profesional del turno, o a los contactos de derivación que llevan historias clínicas, y la responde él. Al paciente no le enviamos nada."
        confirmLabel="Pasar al profesional"
        destructive={false}
        onConfirm={() => stubs.pass(handoff.id)}
      />
      <ConfirmDialog
        open={dropping}
        onOpenChange={setDropping}
        title="¿Descartar la respuesta retenida?"
        description="No le llega al paciente. La derivación sigue pendiente hasta que alguien le responda o la marque como resuelta."
        confirmLabel="Descartar respuesta"
        onConfirm={() => stubs.drop(handoff.id)}
      />
    </article>
  );
}

/** The open handoffs under one label, with what the assistant leaves to them said once. */
function HandoffsSection(props: { handoffs: OpenHandoff[]; stubs: HandoffStubs }) {
  return (
    <section aria-label="Derivaciones" className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <SectionLabel>Derivaciones</SectionLabel>
        <p className="text-muted-foreground">
          {props.handoffs.length === 0
            ? "Sin derivaciones pendientes."
            : "El asistente no contesta sobre estos temas hasta que alguien le responda al paciente o los marque como resueltos."}
        </p>
      </div>
      {props.handoffs.map((handoff) => (
        <HandoffItem key={handoff.id} handoff={handoff} stubs={props.stubs} />
      ))}
    </section>
  );
}

/** The chat beside a fixed "Detalles" column on a wide screen, the column above it on a phone. */
export function DetailsLayout(props: DetailsProps & { chat: ReactNode }) {
  return (
    <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
      <div className="flex min-w-0 flex-1 flex-col gap-6 max-lg:order-2">{props.chat}</div>
      <Card className="shrink-0 lg:sticky lg:top-4 lg:w-80">
        <CardHeader>
          <div className="flex items-center gap-2">
            <CardTitle>Detalles</CardTitle>
            <NewBadge />
          </div>
        </CardHeader>
        <CardContent>
          {/* Divided by borders, as the screens' lists and a card's footer are: a `Separator` is for toolbars and menus. */}
          <div className="flex flex-col divide-y text-sm *:py-4 *:first:pt-0 *:last:pb-0">
            <WhoAnswers conversationId={props.conversationId} hold={props.hold} />
            <WindowSection window={props.window} />
            <HandoffsSection handoffs={props.handoffs} stubs={props.stubs} />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

/** Who to name in the question before a reply takes the conversation from them. */
function holderName(hold: ConversationHold) {
  return hold.fromPhone || hold.holder === null ? "el teléfono del consultorio" : hold.holder;
}

/**
 * The reply box, always shown: sending takes the conversation over first when
 * the reader does not hold it, after asking when someone else does. The
 * suggestion (a held reply the reader may use, else the assistant's) shows as
 * ghost text in the empty box, with the Tab key after its last word.
 */
export function PrototypeReplyBox(props: {
  conversationId: string;
  hold: ConversationHold | null;
  suggestion: string | null;
  unsent: string;
  onUnsent: (text: string) => void;
  onSent: () => void;
}) {
  const { running, run } = useHoldAction();
  const [text, setText] = useState(props.unsent);
  const [used, setUsed] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const suggestion = props.suggestion !== used ? props.suggestion : null;
  const showSuggestion = text === "" && suggestion !== null;
  const heldByOther = props.hold !== null && !props.hold.mine ? props.hold : null;

  function change(next: string) {
    setText(next);
    props.onUnsent(next);
  }

  async function send() {
    const data = { conversationId: props.conversationId };
    if (
      !props.hold?.mine &&
      !(await run("take-over-conversation", () => takeOverConversation({ data })))
    ) {
      return;
    }
    let unconfirmed = false;
    const sent = await run("reply-to-conversation", async () => {
      const result = await replyToConversation({ data: { ...data, text } });
      unconfirmed = !result.ok && result.reason === "sendUnconfirmed";
      return result;
    });
    if (sent || unconfirmed) {
      change("");
      setUsed(props.suggestion);
      props.onSent();
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (heldByOther) {
      setAsking(true);
    } else {
      void send();
    }
  }

  return (
    <form method="post" noValidate className="flex items-end gap-2" onSubmit={submit}>
      <Field>
        <InputGroup className="h-auto">
          {/* The ghost suggestion and the box share one grid cell: the box grows to the suggestion's height, and the Tab key follows its last word. */}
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
              aria-description={
                showSuggestion ? `Sugerencia, Tab para usarla: ${suggestion}` : undefined
              }
              value={text}
              maxLength={maxReplyLength}
              placeholder={suggestion ? undefined : "Escribí una respuesta"}
              onChange={(event) => change(event.target.value)}
              // oxlint-disable-next-line ui/no-key-handler -- PROTOTYPE (#605): Leo made Tab-to-accept an exception.
              onKeyDown={(event) => {
                if (event.key === "Tab" && !event.shiftKey && showSuggestion) {
                  event.preventDefault();
                  change(suggestion);
                }
              }}
            />
          </div>
        </InputGroup>
      </Field>
      <Button
        type="submit"
        size="icon"
        aria-label="Enviar"
        disabled={running || text.trim() === ""}
      >
        {running ? <Spinner aria-hidden /> : <SendIcon aria-hidden />}
      </Button>
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title="¿Responder en lugar de quien tiene la conversación?"
        description={`La conversación la tiene ${heldByOther ? holderName(heldByOther) : "otra persona"}. Si respondés, pasa a vos.`}
        confirmLabel="Responder"
        destructive={false}
        onConfirm={() => void send()}
      />
    </form>
  );
}
