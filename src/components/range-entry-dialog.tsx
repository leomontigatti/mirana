import { Trash2Icon } from "lucide-react";
import { useState } from "react";

import { DialogQuestion, useDialogQuestion } from "#/components/dialog-question.tsx";
import { rangeEntryFields, rangeEntryProblems } from "#/components/range-entry-problems.ts";
import { answering, questionAfter, questionText } from "#/components/range-entry-question.ts";
import type { NoticeQuestion, QuestionSubject } from "#/components/range-entry-question.ts";
import { entryValues, readRangeEntry } from "#/components/range-entry-values.ts";
import type { EntryValues } from "#/components/range-entry-values.ts";
import { SaveForm } from "#/components/save-form.tsx";
import { Button } from "#/components/ui/button.tsx";
import { DateInput, TimeInput } from "#/components/ui/date-time-input.tsx";
import { useDialogForm } from "#/components/ui/dialog-form.ts";
import { Dialog, DialogContent, DialogHeader } from "#/components/ui/dialog.tsx";
import { Field } from "#/components/ui/field.tsx";
import { Select } from "#/components/ui/select.tsx";
import type { SelectOption } from "#/components/ui/select.tsx";
import { useRefresh } from "#/hooks/use-refresh.ts";
import { useSave } from "#/hooks/use-save.ts";
import type { Problems } from "#/hooks/use-save.ts";
import { useToastAction } from "#/hooks/use-toast-action.ts";
import { requiredText } from "#/lib/form-text.ts";
import { rangeEntrySchema } from "#/lib/time-ranges.ts";
import type { AffectsAppointments, Notice, RangeEntry } from "#/lib/time-ranges.ts";
import { isListStale } from "#/lib/changed-meanwhile.ts";

// The dialog of a closure or a time off: when it is, in whole days or by hours, and `Eliminar`.

const kinds = [
  { value: "days", label: "Días completos" },
  { value: "hours", label: "Por horas" },
];

const labels = {
  firstDate: "Desde",
  lastDate: "Hasta (inclusive)",
  startDate: "Fecha de inicio",
  startTime: "Hora de inicio",
  endDate: "Fecha de fin",
  endTime: "Hora de fin",
};

type Refused<Reason> = { ok: false; reason: Reason };

/** What a closure and a time off each say and call. */
export interface RangeEntrySubject<Entry, Reason extends string> {
  /** What the log calls it. */
  tag: string;
  noun: QuestionSubject;
  title: (record: Entry) => string;
  createTitle: string;
  createLabel: string;
  refusals: Record<Reason, { field?: string; text: string }>;
  save: (
    record: Entry | null,
    data: { entry: RangeEntry; owner: string } & Notice,
  ) => Promise<{ ok: true } | Refused<Reason> | AffectsAppointments>;
  removal: {
    question: string;
    lost: string;
    call: (record: Entry) => Promise<{ ok: true } | Refused<Reason>>;
  };
}

interface Edited<Entry, Reason extends string> {
  subject: RangeEntrySubject<Entry, Reason>;
  /** As listed, or `null` for a new one. */
  record: Entry | null;
  /** Whose a new one can be, where that is asked. */
  owners?: readonly SelectOption[];
}

type Listed = { id: string; entry: RangeEntry };

export function RangeEntryDialog<Entry extends Listed, Reason extends string>({
  open,
  onOpenChange,
  ...edited
}: Edited<Entry, Reason> & { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <RangeEntryForm key={edited.record?.id} {...edited} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function RangeEntryForm<Entry extends Listed, Reason extends string>({
  subject,
  record,
  owners = [],
  onClose,
}: Edited<Entry, Reason> & { onClose: () => void }) {
  const asksOwner = record === null && owners.length > 0;
  const [opened] = useState(() =>
    entryValues(record?.entry ?? null, owners.length === 1 ? (owners[0]?.value ?? "") : ""),
  );
  const [values, setValues] = useState(opened);
  const refresh = useRefresh();
  const saving = useSave(`${subject.tag}-save`, subject.refusals);
  const removing = useToastAction(`${subject.tag}-remove`, subject.refusals);
  const { question, ask, drop } = useDialogQuestion();
  const leave = useDialogForm({ values, isSaving: saving.isSaving || removing.isRunning });

  const done = async () => {
    await refresh();
    onClose();
  };

  /** What the server answered, or what it asks first: see `questionAfter`. */
  async function answerTo(sent: EntryValues, entry: RangeEntry, notice: Notice) {
    try {
      const answer = await subject.save(record, { entry, owner: sent.owner, ...notice });
      if ("affected" in answer) {
        return { ok: true as const, asked: questionAfter(sent, answer) };
      }
      if (answer.ok) {
        return { ok: true as const, asked: null };
      }
      if (isListStale(answer.reason)) {
        // The list shows it as it is now, to open it again.
        await refresh();
      }
      // Back to the form before it says what is wrong, which takes the focus.
      drop();
      return answer;
    } catch (error) {
      drop();
      throw error;
    }
  }

  /**
   * Saves, unless it takes appointments out of their hours: the server refuses it then until told
   * whether to write to the patients, and is asked again when their count changed meanwhile.
   */
  async function saveWith(sent: EntryValues, notice: Notice) {
    const input = rangeEntrySchema.safeParse(readRangeEntry(sent));
    if (input.success) {
      await saving.save(
        () => answerTo(sent, input.data, notice),
        ({ asked }) => (asked ? askToTell(asked) : done()),
      );
    }
  }

  function askToTell(asked: NoticeQuestion<EntryValues>) {
    const answerWith = (tellPatients: boolean) => () => {
      const again = answering(asked, tellPatients);
      return saveWith(again.values, again.notice);
    };
    ask({
      title: "¿Avisar a los pacientes por WhatsApp?",
      description: questionText(subject.noun, asked.affected),
      confirmLabel: "Avisar por WhatsApp",
      onConfirm: answerWith(true),
      alternative: { label: "Guardar sin avisar", onSelect: answerWith(false) },
    });
  }

  function submit() {
    const wrong = rangeEntryProblems(values);
    if (asksOwner && values.owner === "") {
      wrong.set("owner", requiredText);
    }
    if (wrong.size > 0) {
      saving.setProblems(wrong);
    } else if (record && JSON.stringify(values) === JSON.stringify(opened)) {
      onClose();
    } else {
      void saveWith(values, {});
    }
  }

  const askToRemove = (listed: Entry) =>
    ask({
      title: subject.removal.question,
      description: subject.removal.lost,
      confirmLabel: "Eliminar",
      onConfirm: async () => {
        const isGone = await removing.run(() => subject.removal.call(listed), done);
        // Once it is gone the question stays as it is while the dialog closes.
        if (!isGone) {
          drop();
        }
      },
    });

  return (
    <DialogQuestion question={question} onCancel={drop}>
      <DialogHeader title={record ? subject.title(record) : subject.createTitle} />
      <SaveForm
        problems={saving.problems}
        isSaving={saving.isSaving}
        submitLabel={record ? "Guardar cambios" : subject.createLabel}
        onSubmit={submit}
        onCancel={() => leave(onClose)}
        aside={
          record && (
            <Button
              variant="destructive"
              disabled={saving.isSaving}
              onClick={() => askToRemove(record)}
            >
              <Trash2Icon aria-hidden="true" /> Eliminar
            </Button>
          )
        }
      >
        {asksOwner && (
          <Field label="Profesional" problem={saving.problems.get("owner")}>
            <Select
              options={owners}
              value={values.owner}
              placeholder="Elegí un profesional"
              onValueChange={(owner) => setValues((held) => ({ ...held, owner }))}
            />
          </Field>
        )}
        <Field label="Duración">
          <Select
            options={kinds}
            value={values.kind}
            onValueChange={(kind) =>
              setValues((held) => ({ ...held, kind: kind === "hours" ? "hours" : "days" }))
            }
          />
        </Field>
        <WhenFields values={values} onChange={setValues} problems={saving.problems} />
      </SaveForm>
    </DialogQuestion>
  );
}

function WhenFields(props: {
  values: EntryValues;
  onChange: (values: EntryValues) => void;
  problems: Problems;
}) {
  const { values, onChange } = props;
  return (
    <div className="grid items-start gap-4 sm:grid-cols-2">
      {rangeEntryFields[values.kind].map((name) => {
        const Box = name.endsWith("Time") ? TimeInput : DateInput;
        return (
          <Field key={name} label={labels[name]} problem={props.problems.get(name)}>
            <Box
              value={values[name]}
              onValueChange={(value) => onChange({ ...values, [name]: value })}
            />
          </Field>
        );
      })}
    </div>
  );
}
