import { useQuery } from "@tanstack/react-query";
import { Link, useRouteContext } from "@tanstack/react-router";
import { MessagesSquareIcon } from "lucide-react";
import { useState } from "react";

import { Alert, AlertAction, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Badge } from "#/components/ui/badge.tsx";
import { Button } from "#/components/ui/button.tsx";
import { ConversationRow, ConversationRows } from "#/components/ui/conversation-row.tsx";
import { EmptyState } from "#/components/ui/empty-state.tsx";
import { SearchInput } from "#/components/ui/search-input.tsx";
import { TopBar } from "#/components/ui/top-bar.tsx";
import { ViewButtons } from "#/components/ui/view-buttons.tsx";
import { useDebounced } from "#/hooks/use-debounced.ts";
import { conversationPageSize, longestList, longestSearch } from "#/lib/whatsapp-messages.ts";
import type { ConversationSummary, InboxCounts } from "#/organization/inbox.ts";
import { useInboxMemory } from "#/routes/_app/conversaciones/-inbox-memory.tsx";
import { conversationListQuery, firstList } from "#/routes/_app/conversaciones/-inbox-queries.ts";
import type { InboxView } from "#/routes/_app/conversaciones/-inbox-queries.ts";
import {
  conversationName,
  messageText,
  registeredName,
  rowTime,
} from "#/routes/_app/conversaciones/-labels.ts";
import { MessageStatusIcon } from "#/routes/_app/conversaciones/-message-status.tsx";

// The inbox's list: those with an open handoff first, then latest first. The search text stays out
// of the address: a URL ends up in proxy logs and the browser's history, and patient data must not.

const views: { value: InboxView; label: string; count: (counts: InboxCounts) => number }[] = [
  { value: "all", label: "Todas", count: () => 0 },
  { value: "unread", label: "Sin leer", count: ({ unread }) => unread },
  { value: "handedOff", label: "Derivadas", count: ({ withHandoff }) => withHandoff },
];

const nothing: Record<InboxView, { title: string; description: string }> = {
  all: {
    title: "Sin conversaciones",
    description: "Todavía no hay conversaciones de WhatsApp.",
  },
  unread: { title: "Nada sin leer", description: "Los mensajes nuevos aparecen acá." },
  handedOff: {
    title: "Sin derivaciones abiertas",
    description: "Ninguna conversación espera la respuesta de una persona.",
  },
};

export function ConversationList() {
  const { viewer } = useRouteContext({ from: "/_app" });
  const [{ view, limit }, setList] = useState(firstList);
  const [typed, setTyped] = useState("");
  const search = useDebounced(typed.trim(), 300).slice(0, longestSearch);
  const { data, isError, isFetching, isPlaceholderData, refetch } = useQuery(
    conversationListQuery(viewer, { view, search, limit }),
  );
  // Not while `Ver más` brings the rest of the same answer.
  const isSearching =
    typed.trim().slice(0, longestSearch) !== search ||
    (isPlaceholderData && limit === conversationPageSize);

  return (
    <>
      <TopBar title="Conversaciones" />
      <div className="flex flex-col gap-2 p-3">
        <SearchInput
          label="Buscar conversación"
          placeholder="Buscar por paciente o teléfono"
          value={typed}
          isSearching={isSearching}
          onChange={(value) => {
            setTyped(value);
            setList({ ...firstList, view });
          }}
        />
        <ViewButtons
          label="Qué conversaciones ver"
          value={view}
          views={views.map(({ value, label, count }) => ({
            value,
            label,
            count: data ? count(data.counts) : 0,
            isUrgent: true,
          }))}
          onChange={(next) => setList({ ...firstList, view: next })}
        />
      </div>
      {isError && (
        <div className="px-3 pb-3">
          <Alert variant="destructive">
            <AlertTitle>No pudimos actualizar las conversaciones</AlertTitle>
            <AlertDescription>Revisá tu conexión y probá de nuevo.</AlertDescription>
            <AlertAction>
              <Button variant="link" pending={isFetching} onClick={() => void refetch()}>
                Reintentar
              </Button>
            </AlertAction>
          </Alert>
        </div>
      )}
      {/* What was there before answers another question, so none of it stays to be pressed. */}
      {isSearching ? null : data?.conversations.length === 0 ? (
        <div className="flex flex-1 p-3 pt-0">
          <EmptyState
            icon={MessagesSquareIcon}
            {...(search === ""
              ? nothing[view]
              : { title: "Sin resultados", description: "Probá con otro nombre o teléfono." })}
          />
        </div>
      ) : (
        <ConversationRows>
          {data?.conversations.map((conversation) => (
            <ConversationItem key={conversation.id} conversation={conversation} now={data.readAt} />
          ))}
          {data && data.total > data.conversations.length && limit < longestList && (
            <li className="flex flex-col">
              <Button
                variant="ghost"
                pending={isPlaceholderData}
                onClick={() =>
                  setList({
                    ...firstList,
                    view,
                    limit: Math.min(limit + conversationPageSize, longestList),
                  })
                }
              >
                Ver más
              </Button>
            </li>
          )}
        </ConversationRows>
      )}
    </>
  );
}

function ConversationItem(props: { conversation: ConversationSummary; now: number }) {
  const { conversation } = props;
  const { lastMessage } = conversation;
  const { drafts } = useInboxMemory();
  const hasDraft = (drafts.get(conversation.id) ?? "").trim() !== "";
  return (
    <ConversationRow
      link={
        <Link to="/conversaciones/$conversationId" params={{ conversationId: conversation.id }} />
      }
      name={registeredName(conversation)}
      title={conversationName(conversation)}
      status={lastMessage.status && <MessageStatusIcon status={lastMessage.status} isShort />}
      preview={messageText(lastMessage)}
      time={rowTime(lastMessage.sentAt, props.now)}
      unread={conversation.unread}
      // One of them: with both, a name has no room.
      badges={
        hasDraft ? (
          <Badge variant="destructive">Sin enviar</Badge>
        ) : (
          conversation.handoffs.length > 0 && <Badge variant="warning">Derivada</Badge>
        )
      }
    />
  );
}
