import { useState } from "react";

import { useDialogQuestion } from "#/components/dialog-question.tsx";
import { useDialogForm } from "#/components/ui/dialog-form.ts";
import { useRefresh } from "#/hooks/use-refresh.ts";
import { useSave } from "#/hooks/use-save.ts";
import type { Problems } from "#/hooks/use-save.ts";
import { useToastAction } from "#/hooks/use-toast-action.ts";
import { upcomingAppointmentsNotice } from "#/lib/appointments.ts";
import { isListStale } from "#/lib/changed-meanwhile.ts";

type Refused<Reason> = { ok: false; reason: Reason };

/**
 * The form of a record that opens in a dialog from its list, with `Archivar` or `Restaurar` beside
 * its submit: one runs at a time, and either closes the dialog over the list as it is then.
 */
export function useArchivableForm<Reason extends string>(form: {
  /** What the log calls it. */
  tag: string;
  refusals: Parameters<typeof useSave<Reason>>[1];
  values: unknown;
  onClose: () => void;
}) {
  const refresh = useRefresh();
  const { problems, setProblems, isSaving, save } = useSave(`${form.tag}-save`, form.refusals);
  const archiving = useToastAction(`${form.tag}-active`, form.refusals);
  const { question, ask, drop } = useDialogQuestion();
  const leave = useDialogForm({
    values: form.values,
    isSaving: isSaving || archiving.isRunning,
  });
  const values = JSON.stringify(form.values);
  const [opened] = useState(values);
  const done = async () => {
    await refresh();
    form.onClose();
  };
  return {
    problems,
    isSaving,
    isArchiving: archiving.isRunning,
    /** `DialogQuestion`'s, around the form. */
    question,
    drop,
    /** Saves with `call`, unless a field is `wrong` or nothing changed. */
    submit: (wrong: Problems, call: () => Promise<{ ok: true } | Refused<Reason>>) => {
      if (wrong.size > 0) {
        setProblems(wrong);
        return;
      }
      if (values === opened) {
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
    /** Archives or restores. Asks first when it leaves appointments behind or loses what was typed. */
    setActive: async (next: {
      name: string;
      active: boolean;
      change: () => Promise<{ ok: true } | Refused<Reason>>;
      countUpcoming?: () => Promise<{ ok: true; count: number } | Refused<Reason>>;
    }) => {
      const { active, change, countUpcoming } = next;
      let upcoming = 0;
      if (!active && countUpcoming) {
        const isKnown = await archiving.run(countUpcoming, ({ count }) => {
          upcoming = count;
        });
        if (!isKnown) {
          return;
        }
      }
      const losses = [
        ...(upcoming > 0 ? [upcomingAppointmentsNotice(upcoming)] : []),
        ...(values === opened ? [] : ["Lo que escribiste se pierde."]),
      ];
      if (losses.length === 0) {
        await archiving.run(change, done);
        return;
      }
      const label = active ? "Restaurar" : "Archivar";
      ask({
        title: `¿${label} ${next.name}?`,
        description: losses.join(" "),
        confirmLabel: label,
        onConfirm: async () => {
          // Once it is done the question stays as it is while the dialog closes.
          if (!(await archiving.run(change, done))) {
            drop();
          }
        },
      });
    },
    cancel: () => leave(form.onClose),
  };
}
