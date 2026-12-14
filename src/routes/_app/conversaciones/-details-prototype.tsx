import { BotIcon, CheckIcon, ForwardIcon, HandIcon, PanelRightIcon } from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";

import { ConfirmDialog } from "#/components/confirm-dialog.tsx";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Badge } from "#/components/ui/badge.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import { Separator } from "#/components/ui/separator.tsx";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "#/components/ui/sheet.tsx";
import { handoffReasonLabel } from "#/lib/handoff-copy.ts";
import type { HeldReplyCheck } from "#/lib/handoffs.ts";
import type { OpenHandoff } from "#/organization/handoff-inbox.ts";
import type { ConversationHold } from "#/organization/inbox.ts";

import { HoldActions } from "#/routes/_app/conversaciones/-hold.tsx";
import { holdLabel } from "#/routes/_app/conversaciones/-labels.ts";

// PROTOTYPE (#605), never merged: two variants of a "Detalles" panel that
// gathers the assistant's state on a conversation (who answers, each open
// handoff, a held reply under its handoff), with "resolver" instead of
// "cerrar". `?variant=A` is a column beside the chat, `?variant=B` a sheet
// opened from the header. Taking over and giving back are the real actions;
// resolving, passing and dropping are stubs on the page's state. A
// conversation with no open handoff shows two made-up ones.

export const variants = [
  { key: "A", name: "Columna Detalles" },
  { key: "B", name: "Hoja Detalles" },
] as const;

export type VariantKey = (typeof variants)[number]["key"];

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

/** The stubbed handoff actions the variants share; each changes only the page's state. */
export interface HandoffStubs {
  resolve: (handoffId: string) => void;
  pass: (handoffId: string) => void;
  drop: (handoffId: string) => void;
  useReply: (text: string) => void;
}

export interface DetailsProps {
  conversationId: string;
  hold: ConversationHold | null;
  handoffs: OpenHandoff[];
  stubs: HandoffStubs;
}

const names = new Intl.ListFormat("es", { type: "conjunction" });

const heldBecause: Record<HeldReplyCheck, string> = {
  clinical:
    "Habla de algo clínico o de otro paciente. Solo un profesional puede enviarla o corregirla.",
  internals: "Nombra algo interno del asistente. Revisala antes de enviarla o corregirla.",
  announcedHandoff:
    "Le avisa al paciente que derivó la conversación. Revisala antes de enviarla o corregirla.",
};

const waitsFor =
  "El asistente no contesta sobre esto hasta que alguien le responda al paciente o la marque como resuelta.";

function reasonOf(handoff: OpenHandoff) {
  return handoffReasonLabel(handoff.reason, handoff.media);
}

function NewBadge() {
  return <Badge variant="warning">Nuevo</Badge>;
}

/** Who answers: the assistant, or who took it over, with the hold's real actions. */
function WhoAnswers(props: { conversationId: string; hold: ConversationHold | null }) {
  const answering = props.hold === null;
  return (
    <section aria-label="Quién responde" className="flex flex-col gap-2">
      <p className="text-muted-foreground text-xs font-medium">Quién responde</p>
      <p className="flex items-center gap-2 font-medium">
        {answering ? (
          <BotIcon className="size-4" aria-hidden />
        ) : (
          <HandIcon className="size-4" aria-hidden />
        )}
        {holdLabel(props.hold)}
      </p>
      <p className="text-muted-foreground">
        {answering
          ? "Contesta todo menos los temas derivados."
          : "El asistente no contesta mientras alguien tiene la conversación."}
      </p>
      <div className="flex flex-wrap gap-2">
        <HoldActions conversationId={props.conversationId} hold={props.hold} />
      </div>
    </section>
  );
}

/** One open handoff: why, to whom, what the assistant leaves, its held reply, and the actions that end or move it. */
function HandoffItem(props: { handoff: OpenHandoff; stubs: HandoffStubs }) {
  const { handoff, stubs } = props;
  const [resolving, setResolving] = useState(false);
  const [passing, setPassing] = useState(false);
  const [dropping, setDropping] = useState(false);
  const recipients =
    handoff.recipients.length > 0 ? names.format(handoff.recipients) : "nadie todavía";
  return (
    <article className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2 font-medium">
        {reasonOf(handoff)}
        {handoff.forPractitioner && <Badge variant="info">Clínica</Badge>}
      </div>
      <p className="text-muted-foreground">Derivada a {recipients}</p>
      <p>{waitsFor}</p>
      {handoff.heldReply !== null && (
        <div className="bg-muted/50 flex flex-col gap-2 rounded-lg p-3">
          {/* A held reply's handoff already says so in its reason: no second title. */}
          {handoff.reason !== "heldReply" && handoff.reason !== "leakedReply" && (
            <p className="font-medium">Respuesta retenida</p>
          )}
          {handoff.heldBecause && (
            <p className="text-muted-foreground">{heldBecause[handoff.heldBecause]}</p>
          )}
          <p className="whitespace-pre-wrap">{handoff.heldReply}</p>
          <div className="flex flex-wrap gap-2">
            {handoff.mayUseHeldReply && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => stubs.useReply(handoff.heldReply ?? "")}
              >
                Usar esta respuesta
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={() => setDropping(true)}>
              Descartar
            </Button>
          </div>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {handoff.mayAnswer && (
          <Button variant="outline" size="sm" onClick={() => setResolving(true)}>
            <CheckIcon data-icon="inline-start" aria-hidden />
            Marcar como resuelta
          </Button>
        )}
        {handoff.mayPass && (
          <Button variant="ghost" size="sm" onClick={() => setPassing(true)}>
            <ForwardIcon data-icon="inline-start" aria-hidden />
            Pasar al profesional
          </Button>
        )}
      </div>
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

/** Who answers, then each open handoff, divided: the body both variants share. */
function DetailsBody(props: DetailsProps) {
  const sections: ReactNode[] = [
    <WhoAnswers key="hold" conversationId={props.conversationId} hold={props.hold} />,
  ];
  if (props.handoffs.length === 0) {
    sections.push(
      <p key="none" className="text-muted-foreground">
        Sin derivaciones pendientes.
      </p>,
    );
  }
  for (const handoff of props.handoffs) {
    sections.push(<HandoffItem key={handoff.id} handoff={handoff} stubs={props.stubs} />);
  }
  return (
    <div className="flex flex-col gap-4 text-sm">
      {sections.flatMap((section, index) =>
        index === 0 ? [section] : [<Separator key={`separator-${index}`} />, section],
      )}
    </div>
  );
}

/** A: a fixed column beside the chat on a wide screen, above it on a phone; the header keeps only the breadcrumbs. */
export function VariantA(props: DetailsProps & { chat: ReactNode }) {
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
          <DetailsBody {...props} />
        </CardContent>
      </Card>
    </div>
  );
}

/** What the header's one badge says: who answers, and how many topics it leaves to a person. */
function summary(hold: ConversationHold | null, handoffs: OpenHandoff[]) {
  if (hold !== null) {
    return holdLabel(hold);
  }
  if (handoffs.length === 0) {
    return "Asistente";
  }
  return handoffs.length === 1
    ? "Asistente · 1 derivación"
    : `Asistente · ${handoffs.length} derivaciones`;
}

/** B's header slots: one badge for the assistant's state and a `Detalles` button that opens the sheet. */
export function variantBHeader(props: {
  hold: ConversationHold | null;
  handoffs: OpenHandoff[];
  onOpen: () => void;
}) {
  const clinical = props.handoffs.some((handoff) => handoff.forPractitioner);
  return {
    status: (
      <>
        <Badge variant={props.handoffs.length > 0 ? "info" : "secondary"}>
          {summary(props.hold, props.handoffs)}
        </Badge>
        {clinical && <Badge variant="info">Clínica</Badge>}
      </>
    ),
    actions: (
      <Button variant="outline" onClick={props.onOpen}>
        <PanelRightIcon data-icon="inline-start" aria-hidden />
        Detalles
      </Button>
    ),
  };
}

/** B: the chat takes the page; the details open in a sheet from the right, kept mounted by the page's state. */
export function VariantB(
  props: DetailsProps & { chat: ReactNode; open: boolean; onOpenChange: (open: boolean) => void },
) {
  const held = props.handoffs.filter((handoff) => handoff.heldReply !== null).length;
  return (
    <>
      {props.handoffs.length > 0 && (
        <Alert variant="info">
          <AlertTitle>
            {props.handoffs.length === 1
              ? "El asistente deja 1 tema a una persona"
              : `El asistente deja ${props.handoffs.length} temas a personas`}
          </AlertTitle>
          <AlertDescription>
            {held > 0 ? "Retuvo una respuesta. " : ""}Lo demás lo sigue contestando.
          </AlertDescription>
          <AlertAction>
            <Button variant="outline" size="sm" onClick={() => props.onOpenChange(true)}>
              Ver detalles
            </Button>
          </AlertAction>
        </Alert>
      )}
      {props.chat}
      <Sheet open={props.open} onOpenChange={props.onOpenChange}>
        <SheetContent side="right" className="overflow-y-auto">
          <SheetHeader>
            <div className="flex items-center gap-2">
              <SheetTitle>Detalles</SheetTitle>
              <NewBadge />
            </div>
            <SheetDescription>Qué contesta el asistente en esta conversación.</SheetDescription>
          </SheetHeader>
          <div className="px-4 pb-4">
            <DetailsBody {...props} />
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
