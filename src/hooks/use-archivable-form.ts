import { useDialogForm } from "#/components/ui/dialog-form.ts";
import { useRefresh } from "#/hooks/use-refresh.ts";
import { useSave } from "#/hooks/use-save.ts";
import type { Problems } from "#/hooks/use-save.ts";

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
  const saving = useSave(`${form.tag}-save`, form.refusals);
  const archiving = useSave(`${form.tag}-active`, form.refusals);
  const leave = useDialogForm({
    values: form.values,
    isSaving: saving.isSaving || archiving.isSaving,
  });
  const none: Problems = new Map();
  const done = async () => {
    await refresh();
    form.onClose();
  };
  return {
    problems: saving.problems.size > 0 ? saving.problems : archiving.problems,
    isSaving: saving.isSaving,
    isArchiving: archiving.isSaving,
    /** Saves with `call`, unless a field is `wrong`. */
    submit: (
      wrong: Problems,
      call: () => Promise<{ ok: true } | { ok: false; reason: Reason }>,
    ) => {
      archiving.setProblems(none);
      if (wrong.size > 0) {
        saving.setProblems(wrong);
        return;
      }
      void saving.save(call, done);
    },
    /** Archives or restores: `then` is `done`, or what asks first. */
    archive: <Answer extends { ok: true } | { ok: false; reason: Reason }>(
      call: () => Promise<Answer>,
      then: (answer: Answer & { ok: true }) => void | Promise<void>,
    ) => {
      saving.setProblems(none);
      return archiving.save(call, then);
    },
    done,
    cancel: () => leave(form.onClose),
  };
}
