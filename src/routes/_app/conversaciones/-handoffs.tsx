import { CheckIcon, ForwardIcon, StethoscopeIcon } from "lucide-react";
import { useState } from "react";

import { ConfirmDialog } from "#/components/confirm-dialog.tsx";
import { Alert, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Badge } from "#/components/ui/badge.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { handoffReasonLabel } from "#/lib/handoff-copy.ts";
import type { HeldReplyCheck } from "#/lib/handoffs.ts";
import { resolveHandoff, dropHeldReply, passToPractitioner } from "#/server/inbox.functions.ts";
import type { OpenHandoff } from "#/organization/handoff-inbox.ts";
import type { ListedHandoff } from "#/organization/inbox.ts";

import { useInboxAction } from "#/routes/_app/conversaciones/-messages.tsx";

// The open handoffs (ui: "Derivaciones") in the inbox: in the list's
// `Derivación` column, and in the header of the conversation each belongs
// to, where whoever may answer it marks it resolved without a reply, and whoever
// reads one to reception passes it to the practitioner. One to the
// practitioner is marked `Clínica`. A reply a check held shows to every
// reader: on a handoff to the practitioner, one who keeps clinical records
// sends it or fixes it in the reply's box; on one to reception, whoever may
// answer it does; anyone drops it.

const handoffRefusals = {
  unauthenticated: "Tu sesión terminó. Ingresá de nuevo.",
  forbidden:
    "Solo un profesional que lleva historias clínicas puede marcar como resuelta una derivación al profesional.",
  mustChangePassword: "Elegí una contraseña nueva para continuar.",
  invalidInput: "No encontramos la derivación.",
  notFound: "La derivación ya no está abierta. Recargá la página.",
};

const passRefusals = {
  ...handoffRefusals,
  withPractitioner: "Ya hay una derivación al profesional abierta en esta conversación.",
  notFound: "La derivación ya no está abierta, o ya pasó al profesional. Recargá la página.",
};

// A held reply goes while its handoff stays open, so its refusal says the reply is gone.
const dropRefusals = {
  ...handoffRefusals,
  notFound: "La respuesta retenida ya no está. Recargá la página.",
};

const names = new Intl.ListFormat("es", { type: "conjunction" });

/** Who the handoff went to: `Derivada a Rita Paz y Juan Gómez`. */
function sentTo(handoff: Pick<ListedHandoff, "recipients">) {
  return handoff.recipients.length > 0
    ? `Derivada a ${names.format(handoff.recipients)}`
    : "Derivada sin destinatarios";
}

function reasonOf(handoff: Pick<ListedHandoff, "reason" | "media" | "heldReplyDropped">) {
  return handoffReasonLabel(handoff.reason, handoff.media, handoff.heldReplyDropped);
}

function ClinicalBadge() {
  return <Badge variant="info">Clínica</Badge>;
}

/** A conversation's open handoffs in the list's `Derivación` column: why, to whom, and whether clinical. */
export function HandoffSummary({ handoffs }: { handoffs: ListedHandoff[] }) {
  return (
    <div className="flex flex-col gap-1">
      {handoffs.map((handoff) => (
        <div key={handoff.id} className="flex flex-col">
          <span className="flex items-center gap-2">
            {reasonOf(handoff)}
            {handoff.forPractitioner && <ClinicalBadge />}
          </span>
          <span className="text-muted-foreground">{sentTo(handoff)}</span>
        </div>
      ))}
    </div>
  );
}

/** The header's badge for each open handoff, beside who answers the conversation. */
export function HandoffBadges({ handoffs }: { handoffs: OpenHandoff[] }) {
  return handoffs.map((handoff) => (
    <Badge key={handoff.id} variant={handoff.forPractitioner ? "info" : "outline"}>
      {sentTo(handoff)}
      {handoff.forPractitioner && " · Clínica"}
    </Badge>
  ));
}

/** An `info` alert per open handoff: why it was made, and what the assistant leaves to it. */
export function HandoffAlerts(props: { handoffs: OpenHandoff[] }) {
  return props.handoffs.map((handoff) => (
    <Alert key={handoff.id} variant="info">
      <AlertTitle>{reasonOf(handoff)}</AlertTitle>
      <AlertDescription>
        El asistente no contesta sobre esto hasta que alguien le responda al paciente o la marque
        como resuelta.
      </AlertDescription>
    </Alert>
  ));
}

/** The header's actions on the open handoffs: `Pasar al profesional`, and `Marcar como resuelta` for whoever may answer. */
export function HandoffActions({ handoffs }: { handoffs: OpenHandoff[] }) {
  const resolvable = handoffs.filter((handoff) => handoff.mayAnswer);
  return (
    <>
      {handoffs
        .filter((handoff) => handoff.mayPass)
        .map((handoff) => (
          <PassButton key={handoff.id} handoffId={handoff.id} />
        ))}
      {resolvable.map((handoff) => (
        <ResolveButton
          key={handoff.id}
          handoff={handoff}
          clinical={resolvable.length > 1 && handoff.forPractitioner}
        />
      ))}
    </>
  );
}

function PassButton({ handoffId }: { handoffId: string }) {
  const pass = useInboxAction(passRefusals);
  const [confirming, setConfirming] = useState(false);
  return (
    <>
      <Button variant="outline" disabled={pass.running} onClick={() => setConfirming(true)}>
        {pass.running ? (
          <Spinner data-icon="inline-start" aria-hidden />
        ) : (
          <ForwardIcon data-icon="inline-start" aria-hidden />
        )}
        Pasar al profesional
      </Button>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="¿Pasar la derivación al profesional?"
        description="Le llega al profesional del turno, o a los contactos de derivación que llevan historias clínicas, y la responde él. Al paciente no le enviamos nada."
        confirmLabel="Pasar al profesional"
        destructive={false}
        onConfirm={() =>
          void pass.run("pass-to-practitioner", () => passToPractitioner({ data: { handoffId } }))
        }
      />
    </>
  );
}

/** Beside reception's, the clinical handoff's button says so, and on a phone its icon tells them apart. */
function ResolveButton(props: { handoff: OpenHandoff; clinical: boolean }) {
  const resolve = useInboxAction(handoffRefusals);
  const [confirming, setConfirming] = useState(false);
  const data = { handoffId: props.handoff.id };
  return (
    <>
      <Button variant="outline" disabled={resolve.running} onClick={() => setConfirming(true)}>
        {resolve.running ? (
          <Spinner data-icon="inline-start" aria-hidden />
        ) : props.clinical ? (
          <StethoscopeIcon data-icon="inline-start" aria-hidden />
        ) : (
          <CheckIcon data-icon="inline-start" aria-hidden />
        )}
        {props.clinical ? "Marcar como resuelta · Clínica" : "Marcar como resuelta"}
      </Button>
      {/* A reply can still follow, so resolving is not a destructive action; a held reply goes with it. */}
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="¿Marcar la derivación como resuelta?"
        description={`Usalo cuando no queda nada que contestarle al paciente. La derivación «${reasonOf(props.handoff)}» deja de figurar como abierta${props.handoff.heldReply === null ? "" : ", y su respuesta retenida se descarta"}.`}
        confirmLabel="Marcar como resuelta"
        destructive={false}
        onConfirm={() => void resolve.run("resolve-handoff", () => resolveHandoff({ data }))}
      />
    </>
  );
}

/** Why a held reply was not sent, and who may send it, by the check that held it. */
const heldBecause: Record<HeldReplyCheck, string> = {
  clinical:
    "No se envió porque habla de algo clínico o de otro paciente. Solo un profesional puede enviarla o corregirla.",
  internals:
    "No se envió porque nombra algo interno del asistente. Revisala antes de enviarla o corregirla.",
  announcedHandoff:
    "No se envió porque le avisa al paciente que derivó la conversación. Revisala antes de enviarla o corregirla.",
};

/** The replies a check held on the conversation's open handoffs. */
export function HeldReplies(props: {
  handoffs: OpenHandoff[];
  /** Puts a held reply in the reply's box. */
  onUseReply: (text: string) => void;
}) {
  return props.handoffs.flatMap((handoff) => {
    const text = handoff.heldReply;
    const because = handoff.heldBecause;
    return text === null
      ? []
      : [
          <HeldReply
            key={handoff.id}
            handoffId={handoff.id}
            text={text}
            because={because && heldBecause[because]}
            onUse={handoff.mayUseHeldReply ? () => props.onUseReply(text) : null}
          />,
        ];
  });
}

/**
 * The reply a check held, which whoever may use it sends or fixes in the
 * reply's box (`onUse`, `null` for anyone else), and anyone who reads it drops.
 */
function HeldReply(props: {
  handoffId: string;
  text: string;
  /** Why it was not sent; `null` when the check that held it is not known. */
  because: string | null;
  onUse: (() => void) | null;
}) {
  const drop = useInboxAction(dropRefusals);
  const [confirming, setConfirming] = useState(false);
  return (
    <section
      aria-label="Respuesta retenida del asistente"
      className="bg-muted/50 flex flex-col gap-3 rounded-lg p-3 text-sm"
    >
      <div className="flex flex-col gap-1">
        <p className="font-medium">Respuesta retenida del asistente</p>
        {props.because && <p className="text-muted-foreground">{props.because}</p>}
      </div>
      <p className="whitespace-pre-wrap">{props.text}</p>
      <div className="flex flex-wrap gap-2">
        {props.onUse && (
          <Button variant="outline" size="sm" onClick={props.onUse}>
            Usar esta respuesta
          </Button>
        )}
        <Button
          variant="ghost"
          size="sm"
          disabled={drop.running}
          onClick={() => setConfirming(true)}
        >
          {drop.running && <Spinner data-icon="inline-start" aria-hidden />}
          Descartar
        </Button>
      </div>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="¿Descartar la respuesta retenida?"
        description="No le llega al paciente. La derivación sigue abierta hasta que le respondas o la marques como resuelta."
        confirmLabel="Descartar respuesta"
        onConfirm={() =>
          void drop.run("drop-held-reply", () =>
            dropHeldReply({ data: { handoffId: props.handoffId } }),
          )
        }
      />
    </section>
  );
}
