import { useState } from "react";

import { useDialog } from "#/hooks/use-dialog.ts";
import { useToastAction } from "#/hooks/use-toast-action.ts";

/**
 * A dialog that starts from what the server holds as it opens: `open` reads it first, anew each time,
 * and a refusal is a toast. `held` is what it was asked for and what was read; its `opening` keys the
 * dialog's content, so none starts from an earlier one's.
 */
export function useReadDialog<Asked, Read extends { ok: true }, Reason extends string>(
  tag: string,
  refusals: Record<Reason, { text: string }>,
  read: (asked: Asked) => Promise<Read | { ok: false; reason: Reason }>,
) {
  const { isRunning, run } = useToastAction(tag, refusals);
  const { show, shown } = useDialog();
  const [held, setHeld] = useState<{ asked: Asked; read: Read; opening: number } | null>(null);
  return {
    shown,
    held,
    open: (asked: Asked) => {
      // Pressed again while it reads, the first one opens.
      if (!isRunning) {
        void run(
          () => read(asked),
          (answer: Read) => {
            setHeld((last) => ({ asked, read: answer, opening: (last?.opening ?? 0) + 1 }));
            show();
          },
        );
      }
    },
  };
}
