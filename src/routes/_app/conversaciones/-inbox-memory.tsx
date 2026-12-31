import { createContext, useContext, useState } from "react";
import type { ReactNode } from "react";

import type { Suggestion } from "#/routes/_app/conversaciones/-labels.ts";

// What the inbox remembers while it is on screen, whichever conversation is open: what the member
// wrote and has not sent in each, and the held replies that went, so none is offered again.

interface InboxMemory {
  drafts: ReadonlyMap<string, string>;
  /** Changes a conversation's draft from what it is by then: a send that ends later may clear it. */
  setDraft: (conversationId: string, change: (last: string) => string) => void;
  sentSuggestions: readonly Suggestion[];
  addSentSuggestion: (suggestion: Suggestion) => void;
}

const InboxMemoryContext = createContext<InboxMemory | null>(null);

export function InboxMemoryProvider({ children }: { children: ReactNode }) {
  const [drafts, setDrafts] = useState<ReadonlyMap<string, string>>(new Map());
  const [sentSuggestions, setSentSuggestions] = useState<readonly Suggestion[]>([]);
  return (
    <InboxMemoryContext
      value={{
        drafts,
        setDraft: (conversationId, change) =>
          setDrafts((last) =>
            new Map(last).set(conversationId, change(last.get(conversationId) ?? "")),
          ),
        sentSuggestions,
        addSentSuggestion: (suggestion) => setSentSuggestions((sent) => [...sent, suggestion]),
      }}
    >
      {children}
    </InboxMemoryContext>
  );
}

export function useInboxMemory() {
  const memory = useContext(InboxMemoryContext);
  if (memory === null) {
    throw new Error("the inbox's memory is read outside the inbox");
  }
  return memory;
}
