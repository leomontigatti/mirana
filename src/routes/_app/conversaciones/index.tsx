import { createFileRoute } from "@tanstack/react-router";
import { MessagesSquareIcon } from "lucide-react";

import { EmptyState } from "#/components/ui/empty-state.tsx";

export const Route = createFileRoute("/_app/conversaciones/")({
  staticData: { hasOwnTopBar: true },
  component: NothingOpen,
});

function NothingOpen() {
  return (
    <div className="flex flex-1 p-4">
      <EmptyState
        icon={MessagesSquareIcon}
        title="Elegí una conversación"
        description="Se abre acá, con todo lo que se escribieron."
      />
    </div>
  );
}
