import { useRecordForm } from "#/hooks/use-record-form.ts";
import type { Answer } from "#/hooks/use-record-form.ts";
import { upcomingAppointmentsNotice } from "#/lib/appointments.ts";

/** `useRecordForm` with `Archivar` or `Restaurar` beside its submit. */
export function useArchivableForm<Reason extends string>({
  tag,
  ...form
}: Omit<Parameters<typeof useRecordForm<Reason>>[0], "actionTag">) {
  const { action, ask, done, isChanged, ...record } = useRecordForm({
    ...form,
    tag: `${tag}-save`,
    actionTag: `${tag}-active`,
  });
  return {
    ...record,
    isArchiving: action.isRunning,
    /** Archives or restores. Asks first when it leaves appointments behind or loses what was typed. */
    setActive: async (next: {
      name: string;
      active: boolean;
      change: () => Promise<Answer<Reason>>;
      countUpcoming?: () => Promise<{ ok: true; count: number } | { ok: false; reason: Reason }>;
    }) => {
      const { active, change, countUpcoming } = next;
      let upcoming = 0;
      if (!active && countUpcoming) {
        const isKnown = await action.run(countUpcoming, ({ count }) => {
          upcoming = count;
        });
        if (!isKnown) {
          return;
        }
      }
      const losses = [
        ...(upcoming > 0 ? [upcomingAppointmentsNotice(upcoming)] : []),
        ...(isChanged ? ["Lo que escribiste se pierde."] : []),
      ];
      if (losses.length === 0) {
        await action.run(change, done);
        return;
      }
      const label = active ? "Restaurar" : "Archivar";
      ask({
        title: `¿${label} ${next.name}?`,
        description: losses.join(" "),
        confirmLabel: label,
        onConfirm: async () => {
          // Once it is done the question stays as it is while the dialog closes.
          if (!(await action.run(change, done))) {
            record.drop();
          }
        },
      });
    },
  };
}
