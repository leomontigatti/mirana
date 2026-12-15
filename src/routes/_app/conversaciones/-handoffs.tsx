import { CheckIcon, EllipsisIcon, ForwardIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";

import { ConfirmDialog } from "#/components/confirm-dialog.tsx";
import { Badge } from "#/components/ui/badge.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { handoffReasonLabel } from "#/lib/handoff-copy.ts";
import type { HeldReplyCheck } from "#/lib/handoffs.ts";
import { resolveHandoff, dropHeldReply, passToPractitioner } from "#/server/inbox.functions.ts";
import type { OpenHandoff } from "#/organization/handoff-inbox.ts";
import type { ListedHandoff } from "#/organization/inbox.ts";

import { useInboxAction } from "#/routes/_app/conversaciones/-messages.tsx";

// The open handoffs (ui: "Derivaciones") in the inbox: in the list's
// `Derivación` column, and in the "Detalles" column of the conversation each
// belongs to, where whoever may answer it marks it resolved without a reply,
// whoever reads one to reception passes it to the practitioner, and anyone
// drops the reply a check held. One to the practitioner is marked `Clínica`.
// A held reply is the reply box's suggestion for whoever may send it or fix
// it (on a handoff to the practitioner, one who keeps clinical records; on one
// to reception, whoever may answer it), and shows here to everyone else.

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

function reasonOf(handoff: Pick<ListedHandoff, "reason" | "media">) {
  return handoffReasonLabel(handoff.reason, handoff.media);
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

/** Why a held reply was held, after `Retuvo una respuesta:`. */
const heldBecause: Record<HeldReplyCheck, string> = {
  clinical: "habla de algo clínico o de otro paciente. Solo un profesional puede enviarla.",
  internals: "nombra algo interno del asistente. Revisala antes de enviarla.",
  announcedHandoff: "le avisa al paciente que derivó la conversación. Revisala antes de enviarla.",
};

/** The open handoffs, with what the assistant leaves to them said once. */
export function OpenHandoffs(props: {
  handoffs: OpenHandoff[];
  /** The held reply the reply's box suggests, which shows there instead of here. */
  suggestion: string | null;
}) {
  const { handoffs } = props;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-muted-foreground">
        {handoffs.length === 0
          ? "Sin derivaciones pendientes."
          : "El asistente no contesta sobre estos temas hasta que alguien le responda al paciente o los marque como resueltos."}
      </p>
      {handoffs.map((handoff) => (
        <HandoffItem
          key={handoff.id}
          handoff={handoff}
          suggested={handoff.heldReply === props.suggestion}
        />
      ))}
    </div>
  );
}

/** One open handoff: why, to whom, why it holds a reply, and its actions in a menu. */
function HandoffItem({ handoff, suggested }: { handoff: OpenHandoff; suggested: boolean }) {
  const held = handoff.heldReply !== null;
  return (
    <article className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <span className="font-medium">{reasonOf(handoff)}</span>
        {handoff.forPractitioner && <ClinicalBadge />}
        {(handoff.mayAnswer || handoff.mayPass || held) && <HandoffMenu handoff={handoff} />}
      </div>
      <p className="text-muted-foreground">{sentTo(handoff)}</p>
      {handoff.heldBecause && (
        <p className="text-muted-foreground">
          Retuvo una respuesta: {heldBecause[handoff.heldBecause]}
        </p>
      )}
      {held && !suggested && (
        <p className="bg-muted/50 mt-1 rounded-lg p-3 whitespace-pre-wrap">{handoff.heldReply}</p>
      )}
    </article>
  );
}

/** A handoff's actions, icon-only at the end of its row, each behind its question. */
function HandoffMenu({ handoff }: { handoff: OpenHandoff }) {
  const resolve = useInboxAction(handoffRefusals);
  const pass = useInboxAction(passRefusals);
  const drop = useInboxAction(dropRefusals);
  const [asking, setAsking] = useState<"resolve" | "pass" | "drop" | null>(null);
  const running = resolve.running || pass.running || drop.running;
  const data = { handoffId: handoff.id };
  const held = handoff.heldReply !== null;
  const reason = reasonOf(handoff);
  const answer = (open: boolean) => {
    if (!open) {
      setAsking(null);
    }
  };
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              className="ml-auto"
              disabled={running}
              aria-label={`Acciones de «${reason}»`}
            />
          }
        >
          {running ? <Spinner aria-hidden /> : <EllipsisIcon aria-hidden />}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto">
          {handoff.mayAnswer && (
            <DropdownMenuItem onClick={() => setAsking("resolve")}>
              <CheckIcon aria-hidden />
              Marcar como resuelta
            </DropdownMenuItem>
          )}
          {handoff.mayPass && (
            <DropdownMenuItem onClick={() => setAsking("pass")}>
              <ForwardIcon aria-hidden />
              Pasar al profesional
            </DropdownMenuItem>
          )}
          {held && (
            <DropdownMenuItem variant="destructive" onClick={() => setAsking("drop")}>
              <Trash2Icon aria-hidden />
              Descartar respuesta retenida
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {/* A reply can still follow, so resolving is not a destructive action; a held reply goes with it. */}
      <ConfirmDialog
        open={asking === "resolve"}
        onOpenChange={answer}
        title="¿Marcar la derivación como resuelta?"
        description={`Usalo cuando no queda nada que contestarle al paciente. La derivación «${reason}» deja de figurar como abierta${held ? ", y su respuesta retenida se descarta" : ""}.`}
        confirmLabel="Marcar como resuelta"
        destructive={false}
        onConfirm={() => void resolve.run("resolve-handoff", () => resolveHandoff({ data }))}
      />
      <ConfirmDialog
        open={asking === "pass"}
        onOpenChange={answer}
        title="¿Pasar la derivación al profesional?"
        description="Le llega al profesional del turno, o a los contactos de derivación que llevan historias clínicas, y la responde él. Al paciente no le enviamos nada."
        confirmLabel="Pasar al profesional"
        destructive={false}
        onConfirm={() => void pass.run("pass-to-practitioner", () => passToPractitioner({ data }))}
      />
      <ConfirmDialog
        open={asking === "drop"}
        onOpenChange={answer}
        title="¿Descartar la respuesta retenida?"
        description="No le llega al paciente. La derivación sigue abierta hasta que le respondas o la marques como resuelta."
        confirmLabel="Descartar respuesta"
        onConfirm={() => void drop.run("drop-held-reply", () => dropHeldReply({ data }))}
      />
    </>
  );
}
