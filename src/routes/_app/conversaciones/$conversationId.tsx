import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { SearchXIcon } from "lucide-react";
import * as z from "zod";

import { Badge } from "#/components/ui/badge.tsx";
import { Button } from "#/components/ui/button.tsx";
import { ChatDetails, ChatDetailsButton, ChatHeader } from "#/components/ui/chat-header.tsx";
import { EmptyState } from "#/components/ui/empty-state.tsx";
import { useMarkRead } from "#/hooks/use-mark-read.ts";
import { ConversationChat } from "#/routes/_app/conversaciones/-chat.tsx";
import { ConversationDetails } from "#/routes/_app/conversaciones/-details.tsx";
import { useInboxMemory } from "#/routes/_app/conversaciones/-inbox-memory.tsx";
import { conversationQuery } from "#/routes/_app/conversaciones/-inbox-queries.ts";
import type { OpenConversation } from "#/routes/_app/conversaciones/-inbox-queries.ts";
import {
  conversationName,
  registeredName,
  stillSuggested,
  suggestedReply,
} from "#/routes/_app/conversaciones/-labels.ts";
import { ConversationReply } from "#/routes/_app/conversaciones/-reply.tsx";

// One conversation of the inbox: its chat (`-chat.tsx`) over the reply's box, always there, and
// beside it, or in a sheet, who answers it, its window and its open handoffs (`-details.tsx`).
// `mensaje` marks out the message a notification links to, as an opt-out's, whose decision is
// under it.

export const Route = createFileRoute("/_app/conversaciones/$conversationId")({
  validateSearch: z.object({ mensaje: z.uuid().optional().catch(undefined) }),
  loader: async ({ context, params }) => {
    await context.queryClient.fetchQuery(conversationQuery(context.viewer, params.conversationId));
  },
  // The conversation left behind goes at once: a reply written in haste would go to it.
  pendingMs: 0,
  pendingMinMs: 0,
  pendingComponent: () => null,
  staticData: { hasOwnTopBar: true },
  component: ConversationPage,
});

function ConversationPage() {
  const { viewer } = Route.useRouteContext();
  const { conversationId } = Route.useParams();
  const { data: open } = useSuspenseQuery(conversationQuery(viewer, conversationId));
  useMarkRead(conversationId, open?.unreadIds ?? []);
  return open ? <Open open={open} /> : <MissingConversation />;
}

const MissingConversation = () => (
  <div className="flex flex-1 p-4">
    <EmptyState
      icon={SearchXIcon}
      title="No encontramos esta conversación"
      description="Puede que el enlace esté mal o que no te la hayan derivado."
    >
      <Button render={<Link to="/conversaciones" activeOptions={{ exact: true }} />}>
        Volver a Conversaciones
      </Button>
    </EmptyState>
  </div>
);

function Open({ open }: { open: OpenConversation }) {
  const { conversation, handoffs } = open;
  const { mensaje } = Route.useSearch();
  const { drafts, sentSuggestions } = useInboxMemory();
  const suggestion = stillSuggested(suggestedReply(handoffs), sentSuggestions);
  const hasDraft = (drafts.get(conversation.id) ?? "") !== "";
  const details = (
    <ConversationDetails open={open} inBox={hasDraft ? null : (suggestion?.handoffId ?? null)} />
  );
  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col">
        <ChatHeader
          back={<Link to="/conversaciones" activeOptions={{ exact: true }} />}
          name={registeredName(conversation)}
          title={conversationName(conversation)}
          badge={handoffs.length > 0 && <Badge variant="warning">Derivada</Badge>}
          actions={
            <ChatDetailsButton label="Ver los detalles" title="Detalles">
              {details}
            </ChatDetailsButton>
          }
        />
        <ConversationChat
          // Keyed, so each conversation, and each link into one, opens at its newest message or the linked one.
          key={`${conversation.id}:${mensaje ?? ""}`}
          open={open}
          linked={mensaje}
          footer={(showNewest) => (
            <ConversationReply open={open} suggestion={suggestion} onSent={showNewest} />
          )}
        />
      </div>
      <ChatDetails title="Detalles">{details}</ChatDetails>
    </div>
  );
}
