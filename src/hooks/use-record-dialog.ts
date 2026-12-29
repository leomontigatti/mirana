import { useState } from "react";

import { useDialog } from "#/hooks/use-dialog.ts";

/**
 * A list's dialog, which creates a record or edits one. `record` is the one it was opened on, `null`
 * for a new one, and stays while the dialog closes, whatever became of its row.
 */
export function useRecordDialog<Listed>() {
  const { show, shown } = useDialog();
  const [record, setRecord] = useState<Listed | null>(null);
  const open = (next: Listed | null) => {
    setRecord(next);
    show();
  };
  return { create: () => open(null), edit: open, record, shown };
}
