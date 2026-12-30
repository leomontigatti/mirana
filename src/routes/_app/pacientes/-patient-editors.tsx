import { useRouteContext } from "@tanstack/react-router";
import { XIcon } from "lucide-react";
import { useState } from "react";

import { AddButton } from "#/components/add-button.tsx";
import { SaveForm } from "#/components/save-form.tsx";
import { Badge } from "#/components/ui/badge.tsx";
import { Button } from "#/components/ui/button.tsx";
import { ConfirmDialog } from "#/components/ui/confirm-dialog.tsx";
import { useDialogForm } from "#/components/ui/dialog-form.ts";
import { Dialog, DialogContent, DialogHeader } from "#/components/ui/dialog.tsx";
import { Field } from "#/components/ui/field.tsx";
import { IconTooltip } from "#/components/ui/icon-tooltip.tsx";
import { RecordCard } from "#/components/ui/record-card.tsx";
import { Select } from "#/components/ui/select.tsx";
import { useDialog } from "#/hooks/use-dialog.ts";
import { useEditorChoices } from "#/hooks/use-editor-choices.ts";
import { useRecordDialog } from "#/hooks/use-record-dialog.ts";
import { useRefresh } from "#/hooks/use-refresh.ts";
import { useSave } from "#/hooks/use-save.ts";
import { useToastAction } from "#/hooks/use-toast-action.ts";
import { editsPatient } from "#/lib/access.ts";
import { formatDate, practiceTimeZone } from "#/lib/dates.ts";
import { requiredText } from "#/lib/form-text.ts";
import { commonRefusals } from "#/lib/refusal-text.ts";
import type { PatientEditor } from "#/organization/patient-editors.ts";
import { addEditor, removeEditor } from "#/server/patient-editors.functions.ts";

const refusals = {
  ...commonRefusals,
  forbidden: {
    text: "Solo un editor del paciente o un administrador puede cambiar sus editores.",
  },
  notFound: { text: "Ya no es editor de este paciente." },
  invalidEditor: { field: "editorId", text: "Ya no está activo. Elegí otro." },
};

/**
 * The patient page's `Editores`: the practitioners who see and change the patient in full
 * (docs/domain/patients.md § Editors), by name, since when, and whether they still count. An editor or
 * an admin adds one; only an admin removes one.
 */
export function EditorsCard(props: { patientId: string; editors: PatientEditor[] }) {
  const { patientId, editors } = props;
  const { viewer } = useRouteContext({ from: "/_app" });
  const adding = useDialog();
  const removing = useRecordDialog<PatientEditor>();
  const refresh = useRefresh();
  const { run } = useToastAction("patient-editor-remove", refusals);
  const editorIds = editors.map((editor) => editor.userId);
  const asked = removing.record;
  return (
    <RecordCard
      title="Editores"
      action={
        editsPatient(viewer, editorIds) && (
          <AddButton label="Agregar editor" onClick={adding.show} />
        )
      }
    >
      {editors.length === 0 ? (
        <p className="text-muted-foreground">No tiene editores.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {editors.map((editor) => (
            <EditorRow
              key={editor.userId}
              editor={editor}
              onRemove={viewer.roles.includes("admin") ? () => removing.edit(editor) : undefined}
            />
          ))}
        </ul>
      )}
      <ConfirmDialog
        {...removing.shown}
        title={`¿Quitar a ${asked?.name ?? ""} de los editores?`}
        description="Deja de ver y cambiar los datos del paciente. Se puede volver a agregar."
        confirmLabel="Quitar"
        onConfirm={async () => {
          if (asked) {
            await run(() => removeEditor({ data: { patientId, editorId: asked.userId } }), refresh);
          }
        }}
      />
      <Dialog {...adding.shown}>
        <DialogContent>
          <NewEditor
            patientId={patientId}
            listed={editorIds}
            onClose={() => adding.shown.onOpenChange(false)}
          />
        </DialogContent>
      </Dialog>
    </RecordCard>
  );
}

function EditorRow({ editor, onRemove }: { editor: PatientEditor; onRemove?: () => void }) {
  const label = `Quitar a ${editor.name}`;
  return (
    <li className="flex items-center gap-2.5 rounded-lg border px-2.5 py-2">
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{editor.name}</p>
        <p className="text-muted-foreground truncate">
          Desde el {formatDate(editor.addedAt, practiceTimeZone)}
        </p>
      </div>
      {!editor.active && <Badge variant="info">Sin acceso</Badge>}
      {onRemove && (
        <IconTooltip
          label={label}
          render={<Button variant="ghost" size="icon-sm" aria-label={label} onClick={onRemove} />}
        >
          <XIcon aria-hidden="true" />
        </IconTooltip>
      )}
    </li>
  );
}

/** The `+`'s form: an active practitioner not on the list yet. */
function NewEditor(props: { patientId: string; listed: readonly string[]; onClose: () => void }) {
  const { patientId, onClose } = props;
  const [editorId, setEditorId] = useState("");
  const refresh = useRefresh();
  const { problems, setProblems, isSaving, save } = useSave("patient-editor-add", refusals);
  const leave = useDialogForm({ values: editorId, isSaving });
  const options = useEditorChoices()
    .filter(({ userId }) => !props.listed.includes(userId))
    .map(({ userId, name }) => ({ value: userId, label: name }));

  function submit() {
    if (editorId === "") {
      setProblems(new Map([["editorId", requiredText]]));
      return;
    }
    void save(
      () => addEditor({ data: { patientId, editorId } }),
      async () => {
        await refresh();
        onClose();
      },
    );
  }

  return (
    <>
      <DialogHeader title="Agregar editor" description="Ve y cambia los datos del paciente." />
      <SaveForm
        problems={problems}
        isSaving={isSaving}
        submitLabel="Agregar editor"
        onSubmit={submit}
        onCancel={() => leave(onClose)}
      >
        <Field label="Profesional" problem={problems.get("editorId")}>
          <Select
            options={options}
            value={editorId}
            placeholder="Elegí un profesional"
            onValueChange={setEditorId}
          />
        </Field>
      </SaveForm>
    </>
  );
}
