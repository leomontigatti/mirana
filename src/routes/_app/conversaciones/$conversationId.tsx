import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import * as z from "zod";

import { ErrorAlert } from "#/components/admin-form.tsx";

import { ConversationChat } from "#/routes/_app/conversaciones/-chat.tsx";
import { DetailsLayout } from "#/routes/_app/conversaciones/-details.tsx";
import { conversationQuery } from "#/routes/_app/conversaciones/-inbox-queries.ts";
import { pageHead } from "#/lib/page-title.ts";
import {
  conversationName,
  registeredName,
  stillSuggested,
  suggestedReply,
} from "#/routes/_app/conversaciones/-labels.ts";
import { ReplyBox } from "#/routes/_app/conversaciones/-hold.tsx";
import { refusalMessages } from "#/routes/_app/conversaciones/-messages.tsx";
import { PageCrumbs } from "#/components/app-breadcrumbs.tsx";

// One conversation in the inbox as a chat (`-chat.tsx`) as tall as the screen
// leaves it, with the reply's box always in its footer, beside its "Detalles"
// (`-details.tsx`): who answers it, its window and its open handoffs.
// Replying takes the conversation over; a reply a check held is the box's
// suggestion for whoever may send it. `mensaje` marks out the message a
// notification links to, as an opt-out's, whose decision is under it.

export const Route = createFileRoute("/_app/conversaciones/$conversationId")({
  validateSearch: z.object({ mensaje: z.uuid().optional().catch(undefined) }),
  loader: ({ context, params }) =>
    context.queryClient.fetchQuery(conversationQuery(context.viewer, params.conversationId)),
  head: ({ loaderData }) =>
    pageHead(
      loaderData?.conversation.ok
        ? (registeredName(loaderData.conversation.conversation) ?? "Sin registrar")
        : "Conversación",
    ),
  staticData: { crumbs: Crumbs },
  component: ConversationPage,
});

function ConversationPage() {
  const { viewer } = Route.useRouteContext();
  const { conversationId } = Route.useParams();
  const {
    data: { conversation: result, handoffs },
  } = useSuspenseQuery(conversationQuery(viewer, conversationId));
  const { mensaje } = Route.useSearch();
  const [unsent, setUnsent] = useState({ conversationId: "", text: "" });
  // The held replies that went, or may have, with their handoffs: none is offered again while the page lives.
  const [sentSuggestions, setSentSuggestions] = useState<
    NonNullable<ReturnType<typeof suggestedReply>>[]
  >([]);

  if (!result.ok) {
    return (
      <div className="flex flex-col gap-6">
        <ErrorAlert message={refusalMessages[result.reason]} />
      </div>
    );
  }
  const {
    conversation,
    messages,
    hold,
    window,
    lateReplies,
    queuedReopen,
    withdrawnReplies,
    optOuts,
  } = result;
  const open = handoffs.ok ? handoffs.handoffs : [];
  const suggestion = stillSuggested(suggestedReply(open), sentSuggestions);
  const unsentText = unsent.conversationId === conversation.id ? unsent.text : "";

  return (
    // Grows into the height the app's layout leaves it, which bounds the chat's card.
    <DetailsLayout
      conversationId={conversation.id}
      hold={hold}
      window={window}
      handoffs={open}
      inBox={unsentText === "" ? (suggestion?.handoffId ?? null) : null}
      chat={
        <ConversationChat
          // Keyed, so each conversation, and each link into one, opens at its newest message or the linked one.
          key={`${conversation.id}:${mensaje ?? ""}`}
          conversationId={conversation.id}
          messages={messages}
          queuedReopen={queuedReopen}
          lateReplies={lateReplies}
          withdrawnReplies={withdrawnReplies}
          optOuts={optOuts}
          patients={conversation.patients}
          highlighted={mensaje}
          footer={(showNewest) => (
            // Keyed, so what was typed never follows a navigation to another conversation.
            <ReplyBox
              key={conversation.id}
              conversationId={conversation.id}
              hold={hold}
              window={window}
              suggestion={suggestion?.text ?? null}
              onSuggestionSent={() => {
                if (suggestion !== null) {
                  setSentSuggestions((sent) => [...sent, suggestion]);
                }
              }}
              unsent={unsentText}
              onUnsent={(text) => setUnsent({ conversationId: conversation.id, text })}
              onSent={showNewest}
            />
          )}
        />
      }
    />
  );
}

function Crumbs() {
  const { viewer } = Route.useRouteContext();
  const { conversationId } = Route.useParams();
  const {
    data: { conversation },
  } = useSuspenseQuery(conversationQuery(viewer, conversationId));
  return (
    <PageCrumbs
      items={[
        {
          label: conversation.ok ? conversationName(conversation.conversation) : "Conversación",
        },
      ]}
    />
  );
}
