import { useState } from "react";

import { ArchiveButton, RecordTitle } from "#/components/archived.tsx";
import { DialogQuestion } from "#/components/dialog-question.tsx";
import { schemaProblems } from "#/components/form-problems.ts";
import { SaveForm } from "#/components/save-form.tsx";
import { Alert, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Dialog, DialogContent, DialogHeader } from "#/components/ui/dialog.tsx";
import { Field } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Select } from "#/components/ui/select.tsx";
import { useArchivableForm } from "#/hooks/use-archivable-form.ts";
import { changedMeanwhile } from "#/lib/changed-meanwhile.ts";
import { insurerInputSchema, insurerKindLabels, insurerKinds } from "#/lib/coverages.ts";
import type { InsurerInput } from "#/lib/coverages.ts";
import { isOneOf } from "#/lib/is-one-of.ts";
import { commonRefusals } from "#/lib/refusal-text.ts";
import type { Insurer } from "#/organization/insurers.ts";
import {
  addInsurer,
  changeInsurerActive,
  editInsurer,
  getInsurers,
} from "#/server/insurers.functions.ts";

const refusals = {
  ...commonRefusals,
  forbidden: { text: "Solo un administrador puede cambiar las obras sociales y prepagas." },
  notFound: { text: "Ya no encontramos esta obra social o prepaga." },
  changed: { text: "Alguien la cambió mientras tanto. Cerrá y volvé a abrirla." },
  nameTaken: { field: "name", text: "Ya hay una con ese nombre." },
};

const kinds = insurerKinds.map((kind) => ({ value: kind, label: insurerKindLabels[kind] }));

/** An insurer, new (`null`) or as listed: its data, and `Archivar` or `Restaurar`. */
export const InsurerDialog = (props: {
  insurer: Insurer | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) => (
  <Dialog open={props.open} onOpenChange={props.onOpenChange}>
    <DialogContent>
      <InsurerForm
        key={props.insurer?.id}
        insurer={props.insurer}
        onClose={() => props.onOpenChange(false)}
      />
    </DialogContent>
  </Dialog>
);

async function saveInsurer(insurer: Insurer | null, data: InsurerInput) {
  if (!insurer) {
    return addInsurer({ data });
  }
  const now = await getInsurers({ data: { includeInactive: true } });
  if (!now.ok) {
    return now;
  }
  return (
    changedMeanwhile(insurer, now.insurers) ??
    editInsurer({ data: { ...data, insurerId: insurer.id } })
  );
}

const ArchivedAlert = () => (
  <Alert variant="info" role="status">
    <AlertTitle>Obra social o prepaga archivada</AlertTitle>
    <AlertDescription>
      No se puede cargar en coberturas nuevas. Las que ya la tienen la conservan.
    </AlertDescription>
  </Alert>
);

function InsurerForm({ insurer, onClose }: { insurer: Insurer | null; onClose: () => void }) {
  const [name, setName] = useState(insurer?.name ?? "");
  const [kind, setKind] = useState(insurer?.kind ?? insurerKinds[0]);
  const values = { name, kind };
  const form = useArchivableForm({ tag: "insurer", refusals, values, onClose });

  return (
    <DialogQuestion question={form.question} onCancel={form.drop}>
      <DialogHeader
        title={
          <RecordTitle record={insurer} ending="a" createLabel="Nueva obra social o prepaga" />
        }
      />
      {insurer?.active === false && <ArchivedAlert />}
      <SaveForm
        problems={form.problems}
        isSaving={form.isSaving}
        isBusy={form.isArchiving}
        submitLabel={insurer ? "Guardar cambios" : "Crear obra social o prepaga"}
        onSubmit={() =>
          form.submit(schemaProblems(insurerInputSchema, values), () =>
            saveInsurer(insurer, values),
          )
        }
        onCancel={form.cancel}
        aside={
          insurer && (
            <ArchiveButton
              active={insurer.active}
              pending={form.isArchiving}
              disabled={form.isSaving}
              onChange={(active) =>
                void form.setActive({
                  name: insurer.name,
                  active,
                  change: () => changeInsurerActive({ data: { id: insurer.id, active } }),
                })
              }
            />
          )
        }
      >
        <Field label="Nombre" problem={form.problems.get("name")}>
          <Input value={name} onValueChange={setName} autoComplete="off" />
        </Field>
        <Field label="Tipo">
          <Select
            options={kinds}
            value={kind}
            onValueChange={(value) => {
              if (isOneOf(insurerKinds, value)) {
                setKind(value);
              }
            }}
          />
        </Field>
      </SaveForm>
    </DialogQuestion>
  );
}
