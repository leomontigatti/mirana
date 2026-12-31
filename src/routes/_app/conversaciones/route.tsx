import { Outlet, createFileRoute, useParams } from "@tanstack/react-router";
import { cn } from "cn";

import { ConversationList } from "#/routes/_app/conversaciones/-conversation-list.tsx";
import { InboxMemoryProvider } from "#/routes/_app/conversaciones/-inbox-memory.tsx";
import { conversationListQuery, firstList } from "#/routes/_app/conversaciones/-inbox-queries.ts";

// The inbox (ui: "Conversaciones"): the WhatsApp conversations the member reads and, beside them,
// the open one. A phone shows one of the two. Which conversations, and which messages' words, the
// object decides by role (docs/domain/assistant.md § Inbox).
export const Route = createFileRoute("/_app/conversaciones")({
  head: () => ({ meta: [{ title: "Conversaciones · mirana" }] }),
  loader: async ({ context }) => {
    await context.queryClient.ensureQueryData(conversationListQuery(context.viewer, firstList));
  },
  component: Inbox,
});

function Inbox() {
  const isOpen = useParams({ strict: false }).conversationId !== undefined;
  return (
    <InboxMemoryProvider>
      {/* Fills the frame's panel, so what scrolls is the list and the chat, not the page. */}
      <div className="absolute inset-0 flex">
        <section
          aria-label="Conversaciones"
          className={cn(
            "flex w-full flex-col md:w-80 md:shrink-0 md:border-r",
            isOpen && "max-md:hidden",
          )}
        >
          <ConversationList />
        </section>
        <section
          aria-label="Conversación"
          className={cn("flex min-w-0 flex-1 flex-col", !isOpen && "max-md:hidden")}
        >
          <Outlet />
        </section>
      </div>
    </InboxMemoryProvider>
  );
}
