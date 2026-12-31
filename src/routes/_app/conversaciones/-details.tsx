import { Link } from "@tanstack/react-router";
import { BotIcon, HandIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Badge } from "#/components/ui/badge.tsx";
import { Button } from "#/components/ui/button.tsx";
import { useNow } from "#/hooks/use-now.ts";
import type { ConversationHold, ConversationWindow } from "#/organization/inbox.ts";
import { OpenHandoffs } from "#/routes/_app/conversaciones/-handoffs.tsx";
import type { OpenConversation } from "#/routes/_app/conversaciones/-inbox-queries.ts";
import {
  holdLabel,
  numberName,
  windowLeft,
  windowOpenAt,
} from "#/routes/_app/conversaciones/-labels.ts";
import { useInboxAction } from "#/routes/_app/conversaciones/-messages.tsx";
import { returnConversation } from "#/server/inbox.functions.ts";

/**
 * What is known of a conversation: whose number it is, who answers it, its window and its open
 * handoffs. `inBox` is the handoff whose held reply the empty reply's box offers.
 */
export function ConversationDetails(props: { open: OpenConversation; inBox: string | null }) {
  const { conversation, hold, window, handoffs } = props.open;
  return (
    <div className="flex flex-col divide-y text-sm *:py-4 *:first:pt-0 *:last:pb-0">
      <Section label={conversation.patients.length > 1 ? "Pacientes" : "Paciente"}>
        {conversation.patients.length === 0 ? (
          <p className="text-muted-foreground">Sin registrar</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {conversation.patients.map(({ id, name }) => (
              <li key={id}>
                <Button
                  variant="link"
                  className="h-auto border-0 p-0 text-start whitespace-normal"
                  render={<Link to="/pacientes/$patientId" params={{ patientId: id }} />}
                >
                  {name}
                </Button>
              </li>
            ))}
          </ul>
        )}
        <p>{numberName(conversation)}</p>
      </Section>
      <Section label="Quién responde">
        <WhoAnswers conversationId={conversation.id} hold={hold} />
      </Section>
      <Section label="Ventana de conversación">
        <WindowState window={window} />
      </Section>
      <Section label="Derivaciones">
        <OpenHandoffs handoffs={handoffs} inBox={props.inBox} />
      </Section>
    </div>
  );
}

const Section = (props: { label: string; children: ReactNode }) => (
  <section aria-label={props.label} className="flex flex-col items-start gap-2">
    <h3 className="text-xs font-medium">{props.label}</h3>
    {props.children}
  </section>
);

/** Open, with how long it stays so, or closed: what a reply then does is said over its box. */
function WindowState({ window }: { window: ConversationWindow }) {
  const now = useNow(30_000);
  const { closesAt } = window;
  return windowOpenAt(window, now) && closesAt !== null ? (
    <Badge variant="success">Abierta · {windowLeft(closesAt, now)}</Badge>
  ) : (
    <Badge variant="secondary">Cerrada</Badge>
  );
}

const refusals = {
  unauthenticated: "Tu sesión terminó. Ingresá de nuevo.",
  forbidden: "Solo el personal puede responder conversaciones.",
  mustChangePassword: "Elegí una contraseña nueva para continuar.",
  invalidInput: "No encontramos esa conversación.",
  notFound: "No encontramos esa conversación, o no te la derivaron.",
  notHolding: "Otra persona tomó la conversación, o volvió al asistente. Recargá la página.",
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
function WhoAnswers(props: { conversationId: string; hold: ConversationHold | null }) {
  const { conversationId, hold } = props;
  const { running, run } = useInboxAction(refusals);
  const Icon = hold === null ? BotIcon : HandIcon;
  return (
    <>
      <p className="flex items-center gap-2 font-medium">
        <Icon className="size-4 shrink-0" aria-hidden="true" />
        {holdLabel(hold)}
      </p>
      <p className="text-muted-foreground">{assistantWhile(hold)}</p>
      {(hold?.mine || hold?.fromPhone) && (
        <Button
          variant="outline"
          pending={running}
          onClick={() =>
            void run("return-conversation", () => returnConversation({ data: { conversationId } }))
          }
        >
          <BotIcon aria-hidden="true" /> Devolver al asistente
        </Button>
      )}
    </>
  );
}
