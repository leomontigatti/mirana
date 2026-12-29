import { useState } from "react";

import { schemaProblems } from "#/components/form-problems.ts";
import { SaveForm } from "#/components/save-form.tsx";
import { useDialogForm } from "#/components/ui/dialog-form.ts";
import { Dialog, DialogContent, DialogHeader } from "#/components/ui/dialog.tsx";
import { Field } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { useRefresh } from "#/hooks/use-refresh.ts";
import { useSave } from "#/hooks/use-save.ts";
import { officeInputSchema } from "#/lib/offices.ts";
import { withEdits } from "#/lib/with-edits.ts";
import type { Office } from "#/organization/offices.ts";
import { editOffice, getOfficeWithRooms } from "#/server/offices.functions.ts";

import { officeRefusals } from "#/routes/_app/consultorios/-refusals.ts";

/** The organization's one office, which has no page of its own. */
export const OfficeDialog = (props: {
  office: Office;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) => (
  <Dialog open={props.open} onOpenChange={props.onOpenChange}>
    <DialogContent>
      <DialogHeader title="Datos de la sede" />
      <OfficeForm office={props.office} onClose={() => props.onOpenChange(false)} />
    </DialogContent>
  </Dialog>
);

function OfficeForm({ office, onClose }: { office: Office; onClose: () => void }) {
  const refresh = useRefresh();
  const [opened] = useState({ name: office.name, address: office.address });
  const [values, setValues] = useState(opened);
  const { problems, setProblems, isSaving, save } = useSave("office-save", officeRefusals);
  const leave = useDialogForm({ values, isSaving });

  function submit() {
    const wrong = schemaProblems(officeInputSchema, values);
    if (wrong.size > 0) {
      setProblems(wrong);
      return;
    }
    if (values.name === opened.name && values.address === opened.address) {
      onClose();
      return;
    }
    void save(
      async () => {
        const now = await getOfficeWithRooms({ data: { includeInactive: true } });
        if (!now.ok) {
          return now;
        }
        const latest = { name: now.office.name, address: now.office.address };
        return editOffice({
          data: { ...withEdits(opened, values, latest), officeId: office.id },
        });
      },
      async () => {
        await refresh();
        onClose();
      },
    );
  }

  const text = (key: keyof typeof values) => ({
    value: values[key],
    onValueChange: (value: string) => setValues((held) => ({ ...held, [key]: value })),
    autoComplete: "off",
  });
  return (
    <SaveForm
      problems={problems}
      isSaving={isSaving}
      submitLabel="Guardar cambios"
      onSubmit={submit}
      onCancel={() => leave(onClose)}
    >
      <Field label="Nombre" problem={problems.get("name")}>
        <Input {...text("name")} />
      </Field>
      <Field label="Domicilio" problem={problems.get("address")}>
        <Input {...text("address")} placeholder="Av. Colón 1234, Córdoba" />
      </Field>
    </SaveForm>
  );
}
