import { useRef, useState } from "react";

import { useFormAction } from "#/components/admin-form.tsx";
import { ArchivedBadge } from "#/components/archived.tsx";
import { useAppForm } from "#/components/app-form.tsx";
import { FormDialog, useFormDialog } from "#/components/form-dialog.tsx";
import type { FormDialogControl } from "#/components/form-dialog.tsx";
import { fieldProblems, messageIn } from "#/components/form-problems.ts";
import { AddButton, RecordCard, RecordRow } from "#/components/record-card.tsx";
import { useRemoval } from "#/components/removal.tsx";
import { coverageInputSchema, coverageLabel, privateCoverageLabel } from "#/lib/coverages.ts";
import type { CoverageInput } from "#/lib/coverages.ts";
import { addPatientCoverage, deleteCoverage, editCoverage } from "#/server/coverages.functions.ts";
import type { Coverage } from "#/organization/coverages.ts";
import type { Insurer } from "#/organization/insurers.ts";

// The patient page's `Cobertura`: the patient's one coverage, or `Particular`
// when they have none, and the dialog that adds, edits or removes it, which
// offers active insurers, and the coverage's own when that one is archived.

const refusalMessages = {
  unauthenticated: "Tu sesión terminó. Ingresá de nuevo.",
  forbidden: "No tenés permiso para cambiar las coberturas de este paciente.",
  mustChangePassword: "Elegí una contraseña nueva para continuar.",
  invalidInput: "Revisá los datos ingresados.",
  notFound: "No encontramos esa cobertura.",
  insurerInactive: "Esa obra social o prepaga está archivada. Elegí otra.",
  hasCoverage: "El paciente ya tiene una cobertura. Editala o quitala.",
};

type CoverageFields = Pick<CoverageInput, "insurerId" | "plan" | "memberNumber">;

const fieldMessages: Record<keyof CoverageFields, string> = {
  insurerId: "Elegí la obra social o prepaga.",
  plan: "El plan es demasiado largo.",
  memberNumber: "Ingresá el número de afiliado.",
};

const coverageFieldsSchema = coverageInputSchema.pick({
  insurerId: true,
  plan: true,
  memberNumber: true,
});

const noInsurers =
  "No hay obras sociales ni prepagas activas. Un administrador las agrega en Obras sociales.";

/** `Cobertura`: the coverage as a row that opens its dialog, or `Particular` and `+` to add one. */
export function CoverageCard(props: {
  patientId: string;
  coverage: Coverage | null;
  /** The active ones. */
  insurers: Insurer[];
}) {
  const { coverage, insurers } = props;
  const title = useRef<HTMLSpanElement>(null);
  const dialog = useFormDialog(title);
  const canAdd = !coverage && insurers.length > 0;
  return (
    <RecordCard
      title="Cobertura"
      titleRef={title}
      action={canAdd && <AddButton label="Agregar cobertura" onClick={() => dialog.show()} />}
    >
      {coverage ? (
        <RecordRow
          title={
            <>
              {coverageLabel(coverage)}
              <ArchivedBadge active={coverage.insurerActive} ending="a" />
            </>
          }
          description={`Afiliado ${coverage.memberNumber}`}
          onOpen={() => dialog.show()}
        />
      ) : (
        <div className="text-muted-foreground flex flex-col gap-1 text-sm">
          <p>{privateCoverageLabel}</p>
          {insurers.length === 0 && <p>{noInsurers}</p>}
        </div>
      )}
      {dialog.mounted && <CoverageDialog key={dialog.opening} {...props} dialog={dialog} />}
    </RecordCard>
  );
}

/** The insurers a coverage's form offers: the active ones, after its own when that one is archived. */
function offeredInsurers(insurers: Insurer[], coverage: Coverage | null): Insurer[] {
  if (!coverage || coverage.insurerActive) {
    return insurers;
  }
  const own: Insurer = {
    id: coverage.insurerId,
    name: coverage.insurerName,
    kind: coverage.insurerKind,
    active: false,
  };
  return [own, ...insurers];
}

function coverageValues(coverage: Coverage | null) {
  const { insurerId, plan, memberNumber } = coverage ?? noCoverage;
  return { insurerId, plan: plan ?? "", memberNumber };
}

const noCoverage = { insurerId: "", plan: null, memberNumber: "" };

/** The coverage's form and its save: an edit of `coverage`, or the patient's new one. */
function useCoverageForm(
  patientId: string,
  coverage: Coverage | null,
  action: ReturnType<typeof useFormAction<keyof typeof refusalMessages>>,
  dialog: FormDialogControl,
) {
  return useAppForm({
    defaultValues: coverageValues(coverage),
    onSubmit: async ({ value }) => {
      const checked = coverageFieldsSchema.safeParse(value, { reportInput: true });
      if (!checked.success) {
        dialog.showProblems(fieldProblems(checked.error.issues, messageIn(fieldMessages)));
        return;
      }
      const fields = checked.data;
      const saved = await action.run(() =>
        coverage
          ? editCoverage({ data: { ...fields, coverageId: coverage.id } })
          : addPatientCoverage({ data: { ...fields, patientId } }),
      );
      if (saved) {
        dialog.hide();
      }
    },
  });
}

function CoverageDialog(props: {
  patientId: string;
  coverage: Coverage | null;
  insurers: Insurer[];
  dialog: FormDialogControl;
}) {
  const { dialog } = props;
  // As it opened: the page reads it again before the dialog closes.
  const [coverage] = useState(props.coverage);
  const action = useFormAction(refusalMessages, { insurerInactive: "insurerId" });
  const form = useCoverageForm(props.patientId, coverage, action, dialog);
  const removal = useRemoval({
    title: "¿Quitar esta cobertura?",
    description: "El paciente deja de tenerla y queda como particular.",
    pending: action.pending,
    onConfirm: () => {
      if (coverage) {
        void action
          .run(() => deleteCoverage({ data: { coverageId: coverage.id } }))
          .then((removed) => removed && dialog.hide());
      }
    },
  });
  return (
    <FormDialog
      dialog={dialog}
      form={form}
      action={action}
      title={coverage ? "Editar cobertura" : "Agregar cobertura"}
      description="Una sola por paciente. Sin ninguna, es particular."
      submitLabel={coverage ? "Guardar" : "Agregar cobertura"}
      question={removal.question}
      aside={coverage && removal.button}
    >
      <form.AppField name="insurerId">
        {(field) => (
          <field.SelectField
            label="Obra social / prepaga"
            required
            placeholder="Elegí una"
            options={offeredInsurers(props.insurers, coverage).map((insurer) => ({
              value: insurer.id,
              label: insurer.name,
            }))}
          />
        )}
      </form.AppField>
      <form.AppField name="plan">
        {(field) => <field.TextField label="Plan" optional />}
      </form.AppField>
      <form.AppField name="memberNumber">
        {(field) => <field.TextField label="Número de afiliado" required />}
      </form.AppField>
    </FormDialog>
  );
}
