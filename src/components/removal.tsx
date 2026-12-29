import { Trash2Icon } from "lucide-react";
import { useState } from "react";

import type { DialogQuestion } from "#/components/form-dialog.tsx";
import { Button } from "#/components/shadcn/button.tsx";

/** A form dialog's `Quitar`: its `aside` button, and the question it asks in the form's place. */
export function useRemoval(asks: {
  title: string;
  description: string;
  pending: boolean;
  onConfirm: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const question: DialogQuestion = {
    title: asks.title,
    description: asks.description,
    confirmLabel: "Quitar",
    // Back to the form first, where a refusal shows.
    onConfirm: () => {
      setAsking(false);
      asks.onConfirm();
    },
    onCancel: () => setAsking(false),
  };
  return {
    question: asking ? question : null,
    button: (
      <Button
        type="button"
        variant="destructive"
        disabled={asks.pending}
        onClick={() => setAsking(true)}
      >
        <Trash2Icon data-icon="inline-start" aria-hidden />
        Quitar
      </Button>
    ),
  };
}
