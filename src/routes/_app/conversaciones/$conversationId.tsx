import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import * as z from "zod";

import { ErrorAlert } from "#/components/admin-form.tsx";
import { AlertStack } from "#/components/alert-stack.tsx";
import { PageHeader } from "#/components/page-header.tsx";
import { PrototypeSwitcher } from "#/components/prototype-switcher.tsx";
import type { OpenHandoff } from "#/organization/handoff-inbox.ts";
import { takeOverConversation } from "#/server/inbox.functions.ts";

import { ConversationChat } from "#/routes/_app/conversaciones/-chat.tsx";
import { conversationQuery } from "#/routes/_app/conversaciones/-inbox-queries.ts";
import { pageHead } from "#/lib/page-title.ts";
import { conversationName, registeredName } from "#/routes/_app/conversaciones/-labels.ts";
import {
  HandoffActions,
  HandoffBadges,
  HandoffAlerts,
  HeldReplies,
} from "#/routes/_app/conversaciones/-handoffs.tsx";
import {
  HoldActions,
  HoldBadge,
  ReplyBox,
  useHoldAction,
} from "#/routes/_app/conversaciones/-hold.tsx";
import type { ReplyDraft } from "#/routes/_app/conversaciones/-hold.tsx";
import {
  exampleHandoffs,
  exampleSuggestion,
  PrototypeReplyBox,
  usableHeldReply,
  VariantA,
  variants,
  WindowBadge,
} from "#/routes/_app/conversaciones/-details-prototype.tsx";
import type { HandoffStubs } from "#/routes/_app/conversaciones/-details-prototype.tsx";
import { exampleHistory, ShadcnChat } from "#/routes/_app/conversaciones/-messages-prototype.tsx";
import { refusalMessages } from "#/routes/_app/conversaciones/-messages.tsx";
import { PageCrumbs } from "#/components/app-breadcrumbs.tsx";

// One conversation in the inbox as a WhatsApp chat (`-chat.tsx`), with who
// answers it and its open handoffs beside its title, where a member takes it
// over, closes a handoff and replies. A reply the clinical check held goes to
// the reply's box to be sent or fixed, by a practitioner who keeps clinical
// records. `mensaje` marks out the message a notification links to, as an
// opt-out's, whose decision is under it.

export const Route = createFileRoute("/_app/conversaciones/$conversationId")({
  validateSearch: z.object({
    mensaje: z.uuid().optional().catch(undefined),
    // PROTOTYPE (#605): which "Detalles" variant shows; none is today's page.
    variant: z.enum(["A", "B"]).optional().catch(undefined),
  }),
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
  const { mensaje, variant } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const [draft, setDraft] = useState<ReplyDraft | null>(null);
  // PROTOTYPE (#605): the stubbed handoffs, kept by the page so they outlive a reply.
  const [stubbed, setStubbed] = useState<{
    conversationId: string;
    handoffs: OpenHandoff[];
  } | null>(null);
  const [unsent, setUnsent] = useState({ conversationId: "", text: "" });
  const [loadedAt] = useState(() => Date.now());
  const action = useHoldAction();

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
  const real = handoffs.ok ? handoffs.handoffs : [];
  const open =
    variant === undefined
      ? real
      : stubbed?.conversationId === conversation.id
        ? stubbed.handoffs
        : real.length > 0
          ? real
          : exampleHandoffs(conversation.id);
  const change = (map: (handoffs: OpenHandoff[]) => OpenHandoff[]) =>
    setStubbed({ conversationId: conversation.id, handoffs: map(open) });
  const stubs: HandoffStubs = {
    resolve: (id) => change((all) => all.filter((handoff) => handoff.id !== id)),
    pass: (id) =>
      change((all) =>
        all.map((handoff) =>
          handoff.id === id
            ? { ...handoff, forPractitioner: true, mayPass: false, recipients: ["Juan Prueba"] }
            : handoff,
        ),
      ),
    drop: (id) =>
      change((all) =>
        all.map((handoff) =>
          handoff.id === id ? { ...handoff, heldReply: null, heldBecause: null } : handoff,
        ),
      ),
    answered: () => change((all) => all.filter((handoff) => !handoff.mayAnswer)),
  };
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

  const chat = (
    <>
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
    </>
  );
  const switcher = (
    <PrototypeSwitcher
      variants={[{ key: "hoy", name: "Hoy" }, ...variants]}
      current={variant ?? "hoy"}
      onChange={(key) =>
        void navigate({
          search: (previous) => ({
            ...previous,
            variant: key === "hoy" ? undefined : key,
          }),
          replace: true,
        })
      }
    />
  );
  const details = { conversationId: conversation.id, hold, window, handoffs: open, stubs };
  // PROTOTYPE (#605): made-up earlier messages, so a short conversation scrolls.
  const longMessages =
    messages.length >= 10
      ? messages
      : [...exampleHistory(messages[0]?.sentAt ?? loadedAt), ...messages];
  const replyBox = (floating: boolean) => (
    <PrototypeReplyBox
      floating={floating}
      key={conversation.id}
      conversationId={conversation.id}
      hold={hold}
      window={window}
      suggestion={usableHeldReply(open) ?? exampleSuggestion}
      unsent={unsent.conversationId === conversation.id ? unsent.text : ""}
      onUnsent={(text) => setUnsent({ conversationId: conversation.id, text })}
      onSent={stubs.answered}
    />
  );

  if (variant === "B") {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader status={<WindowBadge window={window} />} />
        <VariantA
          {...details}
          chat={
            <ShadcnChat
              conversationId={conversation.id}
              messages={longMessages}
              patientName={registeredName(conversation)}
              after={replyBox(false)}
            />
          }
        />
        {switcher}
      </div>
    );
  }

  if (variant === "A") {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader status={<WindowBadge window={window} />} />
        <VariantA
          {...details}
          chat={
            <ConversationChat
              conversationId={conversation.id}
              messages={longMessages}
              queuedReopen={queuedReopen}
              lateReplies={lateReplies}
              withdrawnReplies={withdrawnReplies}
              optOuts={optOuts}
              highlighted={mensaje}
              senderInFooter
              after={replyBox(true)}
            />
          }
        />
        {switcher}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        status={
          <>
            <HoldBadge hold={hold} />
            <HandoffBadges handoffs={open} />
          </>
        }
        actions={
          <>
            <HandoffActions handoffs={open} />
            <HoldActions conversationId={conversation.id} hold={hold} />
          </>
        }
      />
      <AlertStack>
        <HandoffAlerts handoffs={open} />
      </AlertStack>
      <HeldReplies handoffs={open} onUseReply={(text) => void putInReply(text)} />
      {chat}
      {switcher}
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
          label: conversation.ok ? conversationName(conversation.conversation) : "Conversación",
        },
      ]}
    />
  );
}
