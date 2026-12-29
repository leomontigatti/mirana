import { Trash2Icon } from "lucide-react";
import { useState } from "react";

import { DialogQuestion, useDialogQuestion } from "#/components/dialog-question.tsx";
import { questionText } from "#/components/range-entry-question.ts";
import { entryValues, readRangeEntry } from "#/components/range-entry-values.ts";
import type { EntryValues } from "#/components/range-entry-values.ts";
import { SaveForm } from "#/components/save-form.tsx";
import { Button } from "#/components/ui/button.tsx";
import { DateInput, TimeInput } from "#/components/ui/date-time-input.tsx";
import { useDialogForm } from "#/components/ui/dialog-form.ts";
import { Dialog, DialogContent, DialogHeader } from "#/components/ui/dialog.tsx";
import { Field } from "#/components/ui/field.tsx";
import { Select } from "#/components/ui/select.tsx";
import { useRefresh } from "#/hooks/use-refresh.ts";
import { useSave } from "#/hooks/use-save.ts";
import { useToastAction } from "#/hooks/use-toast-action.ts";
import { changedMeanwhile } from "#/lib/changed-meanwhile.ts";
import { commonRefusals } from "#/lib/refusal-text.ts";
import { rangeEntryLabel, rangeEntrySchema } from "#/lib/time-ranges.ts";
import type { ClosureInput, Notice } from "#/lib/time-ranges.ts";
import type { Closure } from "#/organization/closures.ts";
import {
  addClosure,
  editClosure,
  getClosures,
  removeClosure,
} from "#/server/closures.functions.ts";

import { closureFields, closureProblems } from "#/routes/_app/cierres/-closure-problems.ts";

const refusals = {
  ...commonRefusals,
  forbidden: { text: "Solo un administrador puede cambiar cierres." },
  notFound: { text: "Ya no encontramos este cierre." },
  changed: { text: "Alguien lo cambió mientras tanto. Cerrá y volvé a abrirlo." },
};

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

async function saveClosure(closure: Closure | null, data: ClosureInput) {
  if (!closure) {
    return addClosure({ data });
  }
  const now = await getClosures();
  if (!now.ok) {
    return now;
  }
  return (
    changedMeanwhile(closure, now.closures) ??
    editClosure({ data: { ...data, closureId: closure.id } })
  );
}

/** A closure, new (`null`) or as listed: when it is, and `Eliminar`. */
export const ClosureDialog = (props: {
  closure: Closure | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) => (
  <Dialog open={props.open} onOpenChange={props.onOpenChange}>
    <DialogContent>
      <ClosureForm
        key={props.closure?.id}
        closure={props.closure}
        onClose={() => props.onOpenChange(false)}
      />
    </DialogContent>
  </Dialog>
);

function ClosureForm({ closure, onClose }: { closure: Closure | null; onClose: () => void }) {
  const refresh = useRefresh();
  const [opened] = useState(() => entryValues(closure?.entry ?? null, ""));
  const [values, setValues] = useState(opened);
  const saving = useSave("closure-save", refusals);
  const removing = useToastAction("closure-remove", refusals);
  const { question, ask, drop } = useDialogQuestion();
  const leave = useDialogForm({ values, isSaving: saving.isSaving || removing.isRunning });

  const done = async () => {
    await refresh();
    onClose();
  };

  /**
   * Saves, unless it takes appointments out of their hours: the server refuses it then until told
   * whether to write to the patients, and is asked again when their count changed meanwhile.
   */
  async function saveWith(notice: Notice) {
    const input = rangeEntrySchema.safeParse(readRangeEntry(values));
    if (!input.success) {
      return;
    }
    const data = { entry: input.data, ...notice };
    await saving.save(
      async () => {
        try {
          const answer = await saveClosure(closure, data);
          if (answer.ok) {
            return { ok: true as const, affected: 0 };
          }
          if (answer.reason === "affectsAppointments") {
            return { ok: true as const, affected: answer.affected };
          }
          if (answer.reason === "changed") {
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
      },
      async ({ affected }) => {
        if (affected === 0) {
          await done();
          return;
        }
        const answering = (tellPatients: boolean) => () => saveWith({ tellPatients, affected });
        ask({
          title: "¿Avisar a los pacientes por WhatsApp?",
          description: questionText("closure", affected),
          confirmLabel: "Avisar por WhatsApp",
          onConfirm: answering(true),
          alternative: { label: "Guardar sin avisar", onSelect: answering(false) },
        });
      },
    );
  }

  function submit() {
    const wrong = closureProblems(values);
    if (wrong.size > 0) {
      saving.setProblems(wrong);
      return;
    }
    if (JSON.stringify(values) === JSON.stringify(opened)) {
      onClose();
      return;
    }
    void saveWith({});
  }

  const askToRemove = ({ id }: Closure) =>
    ask({
      title: "¿Eliminar este cierre?",
      description: "El cierre se borra y no se puede recuperar.",
      confirmLabel: "Eliminar",
      onConfirm: async () => {
        const isGone = await removing.run(() => removeClosure({ data: { closureId: id } }), done);
        // Once it is gone the question stays as it is while the dialog closes.
        if (!isGone) {
          drop();
        }
      },
    });

  return (
    <DialogQuestion question={question} onCancel={drop}>
      <DialogHeader title={closure ? rangeEntryLabel(closure.entry) : "Nuevo cierre"} />
      <SaveForm
        problems={saving.problems}
        isSaving={saving.isSaving}
        submitLabel={closure ? "Guardar cambios" : "Crear cierre"}
        onSubmit={submit}
        onCancel={() => leave(onClose)}
        aside={
          closure && (
            <Button
              variant="destructive"
              disabled={saving.isSaving}
              onClick={() => askToRemove(closure)}
            >
              <Trash2Icon aria-hidden="true" /> Eliminar
            </Button>
          )
        }
      >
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
  problems: ReadonlyMap<PropertyKey, string>;
}) {
  const { values, onChange } = props;
  return (
    <div className="grid items-start gap-4 sm:grid-cols-2">
      {closureFields[values.kind].map((name) => {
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
