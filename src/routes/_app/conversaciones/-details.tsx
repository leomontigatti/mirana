import type { ReactNode } from "react";

import { Badge } from "#/components/shadcn/badge.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "#/components/shadcn/card.tsx";
import { useNow } from "#/hooks/use-now.ts";
import type { OpenHandoff } from "#/organization/handoff-inbox.ts";
import type { ConversationHold, ConversationWindow } from "#/organization/inbox.ts";

import { OpenHandoffs } from "#/routes/_app/conversaciones/-handoffs.tsx";
import { WhoAnswers } from "#/routes/_app/conversaciones/-hold.tsx";
import { windowLeft, windowOpenAt } from "#/routes/_app/conversaciones/-labels.ts";

// A conversation's "Detalles": who answers it, its window and its open
// handoffs, in a card in a fixed column beside the chat on a wide screen,
// above it on a phone (#605's pick).

function DetailsSection(props: { label: string; children: ReactNode }) {
  return (
    <section aria-label={props.label} className="flex flex-col gap-2">
      <p className="text-muted-foreground text-xs font-medium">{props.label}</p>
      {props.children}
    </section>
  );
}

/**
 * The conversation window: open, as a badge with how long it stays so, or
 * closed, with what then happens to a reply under the badge.
 */
function ConversationWindowState({ window }: { window: ConversationWindow }) {
  const now = useNow(30_000);
  const { closesAt } = window;
  return windowOpenAt(window, now) && closesAt !== null ? (
    <div>
      <Badge variant="success">Abierta · {windowLeft(closesAt, now)}</Badge>
    </div>
  ) : (
    <>
      <div>
        <Badge variant="secondary">Cerrada</Badge>
      </div>
      <p className="text-muted-foreground">
        Si respondés, le enviamos al paciente una plantilla para reabrirla, y tu respuesta le llega
        cuando conteste.
      </p>
    </>
  );
}

/** The chat beside the "Detalles" column on a wide screen, the column above it on a phone. */
export function DetailsLayout(props: {
  conversationId: string;
  hold: ConversationHold | null;
  window: ConversationWindow;
  handoffs: OpenHandoff[];
  /** The handoff whose held reply the empty reply's box shows. */
  inBox: string | null;
  chat: ReactNode;
}) {
  return (
    <div className="flex flex-1 flex-col gap-6 lg:flex-row">
      <div className="flex min-w-0 flex-1 flex-col max-lg:order-2">{props.chat}</div>
      <Card className="shrink-0 lg:w-80 lg:self-start">
        <CardHeader>
          <CardTitle>Detalles</CardTitle>
        </CardHeader>
        <CardContent>
          {/* Divided by borders, as the screens' lists and a card's footer are: a `Separator` is for toolbars and menus. */}
          <div className="flex flex-col divide-y text-sm *:py-4 *:first:pt-0 *:last:pb-0">
            <DetailsSection label="Quién responde">
              <WhoAnswers conversationId={props.conversationId} hold={props.hold} />
            </DetailsSection>
            <DetailsSection label="Ventana de conversación">
              <ConversationWindowState window={props.window} />
            </DetailsSection>
            <DetailsSection label="Derivaciones">
              <OpenHandoffs handoffs={props.handoffs} inBox={props.inBox} />
            </DetailsSection>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
