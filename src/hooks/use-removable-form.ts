import { useRecordForm } from "#/hooks/use-record-form.ts";
import type { Answer } from "#/hooks/use-record-form.ts";

/** `useRecordForm` with `Quitar` beside its submit. */
export function useRemovableForm<Reason extends string>({
  tag,
  ...form
}: Omit<Parameters<typeof useRecordForm<Reason>>[0], "actionTag">) {
  const { action, ask, done, ...record } = useRecordForm({
    ...form,
    tag: `${tag}-save`,
    actionTag: `${tag}-remove`,
  });
  return {
    ...record,
    isRemoving: action.isRunning,
    askToRemove: (removal: {
      title: string;
      /** What it leaves. */
      description: string;
      call: () => Promise<Answer<Reason>>;
    }) =>
      ask({
        title: removal.title,
        description: removal.description,
        confirmLabel: "Quitar",
        onConfirm: async () => {
          // Once it is gone the question stays as it is while the dialog closes.
          if (!(await action.run(removal.call, done))) {
            record.drop();
          }
        },
      }),
  };
}
