import { useState } from "react";

import { AddButton } from "#/components/add-button.tsx";
import { ArchivedBadge } from "#/components/archived.tsx";
import { DialogQuestion } from "#/components/dialog-question.tsx";
import { schemaProblems } from "#/components/form-problems.ts";
import { RemoveButton } from "#/components/remove-button.tsx";
import { SaveForm } from "#/components/save-form.tsx";
import { Combobox } from "#/components/ui/combobox.tsx";
import { Dialog, DialogContent, DialogHeader } from "#/components/ui/dialog.tsx";
import { Field } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { RecordCard } from "#/components/ui/record-card.tsx";
import { RecordRow, RecordRows } from "#/components/ui/record-row.tsx";
import { useRecordDialog } from "#/hooks/use-record-dialog.ts";
import { useRemovableForm } from "#/hooks/use-removable-form.ts";
import { changedMeanwhile } from "#/lib/changed-meanwhile.ts";
import { coverageInputSchema, coverageLabel, privateCoverageLabel } from "#/lib/coverages.ts";
import type { CoverageInput } from "#/lib/coverages.ts";
import { requiredText } from "#/lib/form-text.ts";
import { commonRefusals } from "#/lib/refusal-text.ts";
import type { Coverage } from "#/organization/coverages.ts";
import type { Insurer } from "#/organization/insurers.ts";
import {
  addPatientCoverage,
  deleteCoverage,
  editCoverage,
  getCoverages,
} from "#/server/coverages.functions.ts";

// The patient page's `Cobertura`: the patient's one coverage, or `Particular` when they have none, and
// the dialog that adds, edits or removes it.

const refusals = {
  ...commonRefusals,
  forbidden: { text: "No tenés permiso para cambiar la cobertura de este paciente." },
  notFound: { text: "Ya no encontramos esta cobertura." },
  changed: { text: "Alguien la cambió mientras tanto. Cerrá y volvé a abrirla." },
  insurerInactive: { field: "insurerId", text: "Está archivada. Elegí otra." },
  hasCoverage: { text: "El paciente ya tiene una cobertura. Cerrá y abrila para cambiarla." },
};

/** The coverage as a row that opens its dialog, or `Particular` and `+` to add one. */
export function CoverageCard(props: {
  patientId: string;
  coverage: Coverage | null;
  /** The active ones. */
  insurers: Insurer[];
}) {
  const { patientId, coverage, insurers } = props;
  const { create, edit, record, shown } = useRecordDialog<Coverage>();
  const canAdd = !coverage && insurers.length > 0;
  return (
    <RecordCard
      title="Cobertura"
      action={canAdd && <AddButton label="Agregar cobertura" onClick={create} />}
    >
      {coverage ? (
        <RecordRows>
          <RecordRow
            title={coverageLabel(coverage)}
            description={`Afiliado ${coverage.memberNumber}`}
            badge={<ArchivedBadge active={coverage.insurerActive} ending="a" />}
            onOpen={() => edit(coverage)}
          />
        </RecordRows>
      ) : (
        <div className="text-muted-foreground flex flex-col gap-1">
          <p>{privateCoverageLabel}</p>
          {insurers.length === 0 && (
            <p>
              No hay obras sociales ni prepagas activas. Un administrador las agrega en Obras
              sociales.
            </p>
          )}
        </div>
      )}
      <Dialog {...shown}>
        <DialogContent>
          <CoverageForm
            key={record?.id}
            patientId={patientId}
            coverage={record}
            insurers={insurers}
            onClose={() => shown.onOpenChange(false)}
          />
        </DialogContent>
      </Dialog>
    </RecordCard>
  );
}

/** What the form offers: the active ones, after the coverage's own when that one is archived. */
const offeredInsurers = (insurers: Insurer[], coverage: Coverage | null) => [
  ...(coverage && !coverage.insurerActive
    ? [{ value: coverage.insurerId, label: coverage.insurerName, detail: "Archivada" }]
    : []),
  ...insurers.map(({ id, name }) => ({ value: id, label: name })),
];

/** Refuses a coverage that someone else changed since it opened. */
async function changedCoverage(coverage: Coverage) {
  const now = await getCoverages({ data: { patientId: coverage.patientId } });
  return now.ok ? changedMeanwhile(coverage, now.coverages) : now;
}

async function saveCoverage(coverage: Coverage | null, data: CoverageInput) {
  if (!coverage) {
    return addPatientCoverage({ data });
  }
  const { patientId: _same, ...changes } = data;
  return (
    (await changedCoverage(coverage)) ??
    editCoverage({ data: { ...changes, coverageId: coverage.id } })
  );
}

const removeCoverage = async (coverage: Coverage) =>
  (await changedCoverage(coverage)) ?? deleteCoverage({ data: { coverageId: coverage.id } });

const noCoverage = { insurerId: "", plan: null, memberNumber: "" };

function coverageValues(coverage: Coverage | null) {
  const { insurerId, plan, memberNumber } = coverage ?? noCoverage;
  return { insurerId, plan: plan ?? "", memberNumber };
}

function CoverageForm(props: {
  patientId: string;
  coverage: Coverage | null;
  insurers: Insurer[];
  onClose: () => void;
}) {
  const { patientId, coverage, onClose } = props;
  const [values, setValues] = useState(() => coverageValues(coverage));
  const form = useRemovableForm({ tag: "coverage", refusals, values, onClose });
  const text = (key: "memberNumber" | "plan") => ({
    value: values[key],
    onValueChange: (value: string) => setValues((held) => ({ ...held, [key]: value })),
  });
  const data = { ...values, patientId };
  return (
    <DialogQuestion question={form.question} onCancel={form.drop}>
      <DialogHeader
        title={coverage ? coverageLabel(coverage) : "Agregar cobertura"}
        description="Una sola por paciente. Sin ninguna, es particular."
      />
      <SaveForm
        problems={form.problems}
        isSaving={form.isSaving}
        submitLabel={coverage ? "Guardar cambios" : "Agregar cobertura"}
        onSubmit={() =>
          form.submit(
            schemaProblems(coverageInputSchema, data, { memberNumber: requiredText }),
            () => saveCoverage(coverage, data),
          )
        }
        onCancel={form.cancel}
        aside={
          coverage && (
            <RemoveButton
              disabled={form.isSaving}
              onClick={() =>
                form.askToRemove({
                  title: "¿Quitar esta cobertura?",
                  description: "El paciente deja de tenerla y queda como particular.",
                  call: () => removeCoverage(coverage),
                })
              }
            />
          )
        }
      >
        <Field label="Obra social / prepaga" problem={form.problems.get("insurerId")}>
          <Combobox
            options={offeredInsurers(props.insurers, coverage)}
            value={values.insurerId || null}
            placeholder="Elegí una"
            emptyText="Ninguna coincide."
            onValueChange={(insurerId) =>
              setValues((held) => ({ ...held, insurerId: insurerId ?? "" }))
            }
          />
        </Field>
        <Field optional label="Plan" problem={form.problems.get("plan")}>
          <Input autoComplete="off" {...text("plan")} />
        </Field>
        <Field label="Número de afiliado" problem={form.problems.get("memberNumber")}>
          <Input autoComplete="off" {...text("memberNumber")} />
        </Field>
      </SaveForm>
    </DialogQuestion>
  );
}
