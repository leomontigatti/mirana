import { useRouteContext } from "@tanstack/react-router";
import { useRef, useState } from "react";

import { ErrorAlert, useFormAction } from "#/components/admin-form.tsx";
import { useAppForm } from "#/components/app-form.tsx";
import { ConfirmDialog } from "#/components/confirm-dialog.tsx";
import { FormDialog, useFormDialog } from "#/components/form-dialog.tsx";
import { useEditorChoices } from "#/components/patient-form.tsx";
import type { FormDialogControl } from "#/components/form-dialog.tsx";
import { AddButton, RecordCard, RecordRow } from "#/components/record-card.tsx";
import { Badge } from "#/components/ui/badge.tsx";
import { Item, ItemContent, ItemDescription, ItemTitle } from "#/components/ui/item.tsx";
import { seesPatientInFull } from "#/lib/access.ts";
import { formatDate, practiceTimeZone } from "#/lib/dates.ts";
import { addEditor, removeEditor } from "#/server/patient-editors.functions.ts";
import type { PatientEditor } from "#/organization/patient-editors.ts";

// The patient page's `Editores`: the practitioners who see and change the
// patient in full (docs/domain/patients.md § Editors). An editor or an admin
// adds one with `+`; an admin's row opens the question that removes it.

const refusalMessages = {
  unauthenticated: "Tu sesión terminó. Ingresá de nuevo.",
  forbidden: "Solo un editor del paciente o un administrador puede cambiar sus editores.",
  mustChangePassword: "Elegí una contraseña nueva para continuar.",
  invalidInput: "Elegí un profesional.",
  notFound: "No encontramos ese editor.",
  invalidEditor: "Ese profesional ya no está activo. Elegí otro.",
};

/** `Editores`: one row each, by name, since when, and whether they still count. */
export function EditorsCard(props: { patientId: string; editors: PatientEditor[] }) {
  const { patientId, editors } = props;
  const { viewer } = useRouteContext({ from: "/_app" });
  const title = useRef<HTMLSpanElement>(null);
  const dialog = useFormDialog(title);
  const removal = useEditorRemoval(patientId);
  const canAdd = seesPatientInFull(
    viewer,
    editors.map((editor) => editor.userId),
  );
  const canRemove = viewer.roles.includes("admin");
  return (
    <RecordCard
      title="Editores"
      titleRef={title}
      action={canAdd && <AddButton label="Agregar editor" onClick={() => dialog.show()} />}
    >
      <ErrorAlert message={removal.action.error} />
      {editors.length === 0 ? (
        <p className="text-muted-foreground text-sm">No tiene editores.</p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {editors.map((editor) => (
            <li key={editor.userId}>
              <EditorRow
                editor={editor}
                onOpen={canRemove ? () => removal.ask(editor) : undefined}
              />
            </li>
          ))}
        </ul>
      )}
      {removal.dialog}
      {dialog.mounted && (
        <AddEditorDialog
          key={dialog.opening}
          patientId={patientId}
          editors={editors}
          dialog={dialog}
        />
      )}
    </RecordCard>
  );
}

/** An editor's row: a button that asks to remove them for an admin, plain text for anyone else. */
function EditorRow(props: { editor: PatientEditor; onOpen: (() => void) | undefined }) {
  const { editor, onOpen } = props;
  const title = (
    <>
      {editor.name}
      {!editor.active && <Badge variant="info">Sin acceso</Badge>}
    </>
  );
  const description = `Desde el ${formatDate(editor.addedAt, practiceTimeZone)}`;
  if (onOpen) {
    return <RecordRow title={title} description={description} onOpen={onOpen} />;
  }
  return (
    <Item variant="outline" size="sm">
      <ItemContent>
        <ItemTitle>{title}</ItemTitle>
        <ItemDescription>{description}</ItemDescription>
      </ItemContent>
    </Item>
  );
}

/** The question that takes an editor off the list, and its refusal. */
function useEditorRemoval(patientId: string) {
  const action = useFormAction(refusalMessages);
  const [asked, setAsked] = useState<PatientEditor | null>(null);
  const dialog = asked && (
    <ConfirmDialog
      open
      onOpenChange={(open) => !open && setAsked(null)}
      title={`¿Quitar a ${asked.name} de los editores?`}
      description="Deja de ver y cambiar los datos del paciente. Se puede volver a agregar."
      confirmLabel="Quitar"
      onConfirm={() =>
        void action.run(() => removeEditor({ data: { patientId, editorId: asked.userId } }))
      }
    />
  );
  return { action, dialog, ask: setAsked };
}

/** The `+`'s dialog: an active practitioner not on the list yet. */
function AddEditorDialog(props: {
  patientId: string;
  editors: PatientEditor[];
  dialog: FormDialogControl;
}) {
  const { patientId, dialog } = props;
  const action = useFormAction(refusalMessages, {
    invalidEditor: "editorId",
    invalidInput: "editorId",
  });
  const choices = useEditorChoices();
  const listed = new Set(props.editors.map((editor) => editor.userId));
  const options = choices
    .filter((choice) => !listed.has(choice.userId))
    .map((choice) => ({ value: choice.userId, label: choice.name }));
  const form = useAppForm({
    defaultValues: { editorId: "" },
    onSubmit: async ({ value }) => {
      if (!value.editorId) {
        dialog.showProblems([{ field: "editorId", message: refusalMessages.invalidInput }]);
        return;
      }
      const added = await action.run(() =>
        addEditor({ data: { patientId, editorId: value.editorId } }),
      );
      if (added) {
        dialog.hide();
      }
    },
  });
  return (
    <FormDialog
      dialog={dialog}
      form={form}
      action={action}
      title="Agregar editor"
      description="Ve y cambia los datos del paciente."
      submitLabel="Agregar editor"
    >
      <form.AppField name="editorId">
        {(field) => (
          <field.SelectField
            label="Profesional"
            required
            placeholder="Elegí uno"
            options={options}
          />
        )}
      </form.AppField>
    </FormDialog>
  );
}
