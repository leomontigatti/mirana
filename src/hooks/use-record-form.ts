import { useState } from "react";

import { useDialogQuestion } from "#/components/dialog-question.tsx";
import { useDialogForm } from "#/components/ui/dialog-form.ts";
import { useRefresh } from "#/hooks/use-refresh.ts";
import { useSave } from "#/hooks/use-save.ts";
import type { Problems } from "#/hooks/use-save.ts";
import { useToastAction } from "#/hooks/use-toast-action.ts";
import { isListStale } from "#/lib/changed-meanwhile.ts";

export type Answer<Reason> = { ok: true } | { ok: false; reason: Reason };

/**
 * The form of a record that opens in a dialog from where it is listed, with an `action` of the
 * record's own beside its submit: one runs at a time, and either closes the dialog over the list as
 * it is then.
 */
export function useRecordForm<Reason extends string>(form: {
  /** What the log calls the save. */
  tag: string;
  /** What it calls the action. */
  actionTag: string;
  refusals: Parameters<typeof useSave<Reason>>[1];
  values: unknown;
  onClose: () => void;
}) {
  const refresh = useRefresh();
  const { problems, setProblems, isSaving, save } = useSave(form.tag, form.refusals);
  const action = useToastAction(form.actionTag, form.refusals);
  const { question, ask, drop } = useDialogQuestion();
  const leave = useDialogForm({ values: form.values, isSaving: isSaving || action.isRunning });
  const values = JSON.stringify(form.values);
  const [opened] = useState(values);
  const isChanged = values !== opened;
  const done = async () => {
    await refresh();
    form.onClose();
  };
  return {
    problems,
    isSaving,
    isChanged,
    /** `DialogQuestion`'s, around the form. */
    question,
    ask,
    drop,
    /** Runs the record's own action, and `done` closes the dialog after it. */
    action,
    done,
    /** Saves with `call`, unless a field is `wrong` or, but after a try that failed (`hasTried`), nothing changed. */
    submit: (wrong: Problems, call: () => Promise<Answer<Reason>>, hasTried = false) => {
      if (wrong.size > 0) {
        setProblems(wrong);
        return;
      }
      if (!isChanged && !hasTried) {
        form.onClose();
        return;
      }
      void save(async () => {
        const answer = await call();
        if (!answer.ok && isListStale(answer.reason)) {
          // The list shows it as it is now, to open it again.
          await refresh();
        }
        return answer;
      }, done);
    },
    cancel: () => leave(form.onClose),
  };
}
