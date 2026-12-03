import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import * as z from "zod";

import { ErrorAlert } from "#/components/admin-form.tsx";
import { PageHeader } from "#/components/page-header.tsx";
import { takeOverConversation } from "#/server/inbox.functions.ts";

import { ConversationChat } from "#/routes/_app/conversaciones/-chat.tsx";
import { conversationQuery } from "#/routes/_app/conversaciones/-inbox-queries.ts";
import { pageHead } from "#/lib/page-title.ts";
import { registeredName } from "#/routes/_app/conversaciones/-labels.ts";
import {
  HandoffActions,
  HandoffBadges,
  HandoffDescription,
  HeldReplies,
} from "#/routes/_app/conversaciones/-handoffs.tsx";
import {
  HoldActions,
  HoldBadge,
  ReplyBox,
  useHoldAction,
} from "#/routes/_app/conversaciones/-hold.tsx";
import type { ReplyDraft } from "#/routes/_app/conversaciones/-hold.tsx";
import { refusalMessages } from "#/routes/_app/conversaciones/-messages.tsx";
import { PageCrumbs } from "#/components/app-breadcrumbs.tsx";

// One conversation in the inbox as a WhatsApp chat (`-chat.tsx`), with who
// answers it and its open handoffs beside its title, where a member takes it
// over, closes a handoff and replies. A reply the clinical check held goes to
// the reply's box to be sent or fixed, by a practitioner who keeps clinical
// records. `mensaje` marks out the message a notification links to, as an
// opt-out's, whose decision is under it.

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
  const [draft, setDraft] = useState<ReplyDraft | null>(null);
  const [unsent, setUnsent] = useState({ conversationId: "", text: "" });
  const action = useHoldAction();

  if (!result.ok) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Conversación" />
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
  // Offered only while an open handoff of this conversation still holds the
  // reply: once sent, dropped or its handoff closed, it never comes back.
  const stillHeld = open.some((handoff) => handoff.heldReply === draft?.text);
  const liveDraft = draft?.conversationId === conversation.id && stillHeld ? draft : null;

  /** Takes the conversation over when the member does not hold it, then puts `text` in the reply's box. */
  async function putInReply(text: string) {
    const data = { conversationId: conversation.id };
    if (
      !hold?.mine &&
      !(await action.run("take-over-conversation", () => takeOverConversation({ data })))
    ) {
      return;
    }
    setDraft({ id: Date.now(), conversationId: conversation.id, text });
    setUnsent({ conversationId: conversation.id, text });
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={registeredName(conversation) ?? "Sin registrar"}
        status={
          <>
            <HoldBadge hold={hold} />
            <HandoffBadges handoffs={open} />
          </>
        }
        description={<HandoffDescription phone={conversation.phone} handoffs={open} />}
        actions={
          <>
            <HandoffActions handoffs={open} />
            <HoldActions conversationId={conversation.id} hold={hold} />
          </>
        }
      />
      <HeldReplies handoffs={open} onUseReply={(text) => void putInReply(text)} />
      <ConversationChat
        conversationId={conversation.id}
        messages={messages}
        queuedReopen={queuedReopen}
        lateReplies={lateReplies}
        withdrawnReplies={withdrawnReplies}
        optOuts={optOuts}
        highlighted={mensaje}
      />
      {/* Keyed, so a draft never follows a navigation to another conversation. */}
      <ReplyBox
        key={conversation.id}
        conversationId={conversation.id}
        hold={hold}
        window={window}
        draft={liveDraft}
        unsent={unsent.conversationId === conversation.id ? unsent.text : ""}
        onUnsent={(text) => setUnsent({ conversationId: conversation.id, text })}
        // A practitioner answering what was handed to them is told reception reads it too.
        readByReception={open.some((handoff) => handoff.forPractitioner && handoff.mayAnswer)}
      />
    </div>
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
          label: conversation.ok
            ? (registeredName(conversation.conversation) ?? "Sin registrar")
            : "Conversación",
        },
      ]}
    />
  );
}
