import { ChevronLeftIcon, ChevronRightIcon, PencilIcon, PlusIcon } from "lucide-react";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { useFormAction } from "#/components/admin-form.tsx";
import { useAppForm } from "#/components/app-form.tsx";
import { FormDialog, useFormDialog } from "#/components/form-dialog.tsx";
import { fieldProblems, messageIn } from "#/components/form-problems.ts";
import { Detail, RecordSection } from "#/components/record-section.tsx";
import { Badge } from "#/components/ui/badge.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from "#/components/ui/item.tsx";
import { coverageInputSchema, coverageLabel, privateCoverageLabel } from "#/lib/coverages.ts";
import { formatDateTime, formatLocalDate, practiceTimeZone } from "#/lib/dates.ts";
import { documentLabel } from "#/lib/patients.ts";
import { addPatientCoverage, editCoverage } from "#/server/coverages.functions.ts";
import type { PatientAppointment } from "#/organization/appointments.ts";
import type { Coverage } from "#/organization/coverages.ts";
import type { Guardian } from "#/organization/guardians.ts";
import type { Insurer } from "#/organization/insurers.ts";
import type { Patient } from "#/organization/patients.ts";

// PROTOTYPE (LEO-43): the patient's read view, `?variant=propuesta` on their
// page. Throwaway: it lives on the prototype branch, never in main.

/** The read view's `Resumen`: the patient's data, coverage, guardians and next appointments. */
export function ProposedSummary(props: {
  patient: Patient;
  conversation: ReactNode;
  coverage: Coverage | null;
  insurers: Insurer[];
  guardians: Guardian[];
  upcoming: PatientAppointment[];
}) {
  const { patient, conversation, guardians, upcoming } = props;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <RecordSection title="Datos personales">
        <dl className="grid gap-4 sm:grid-cols-2">
          <Detail label="Nombre" value={`${patient.firstName} ${patient.lastName}`} />
          <Detail label="Apodo" value={patient.chosenName} />
          <Detail
            label="Fecha de nacimiento"
            value={patient.birthDate && formatLocalDate(patient.birthDate)}
          />
          <Detail label="Documento" value={documentLabel(patient)} />
        </dl>
      </RecordSection>
      <RecordSection title="Contacto" action={conversation}>
        <dl className="grid gap-4 sm:grid-cols-2">
          <Detail label="Teléfono" value={patient.phone} />
          <Detail label="Correo electrónico" value={patient.email} />
          <Detail label="Domicilio" value={patient.address} />
        </dl>
      </RecordSection>
      <ProposedCoverage
        patientId={patient.id}
        coverage={props.coverage}
        insurers={props.insurers}
      />
      <RecordSection
        title="Responsables"
        action={
          <Button
            variant="outline"
            nativeButton={false}
            render={
              <Link
                to="/pacientes/$patientId/responsables/nuevo"
                params={{ patientId: patient.id }}
              />
            }
          >
            <PlusIcon data-icon="inline-start" aria-hidden />
            Agregar
          </Button>
        }
      >
        {guardians.length === 0 ? (
          <p className="text-muted-foreground text-sm">No tiene responsables.</p>
        ) : (
          <ItemGroup>
            {guardians.map((guardian) => (
              <Item
                key={guardian.id}
                variant="outline"
                size="sm"
                render={
                  <Link
                    to="/pacientes/$patientId/responsables/$guardianId"
                    params={{ patientId: patient.id, guardianId: guardian.id }}
                  />
                }
              >
                <ItemContent>
                  <ItemTitle>
                    {guardian.name}
                    {guardian.messageContact && (
                      <Badge variant="secondary">Recibe los mensajes</Badge>
                    )}
                  </ItemTitle>
                  <ItemDescription>
                    {guardian.relationship} · {guardian.phone}
                  </ItemDescription>
                </ItemContent>
                <ItemActions>
                  <ChevronRightIcon className="size-4" />
                </ItemActions>
              </Item>
            ))}
          </ItemGroup>
        )}
      </RecordSection>
      <div className="lg:col-span-2">
        <RecordSection title="Próximos turnos">
          {upcoming.length === 0 ? (
            <p className="text-muted-foreground text-sm">No tiene turnos próximos.</p>
          ) : (
            <ul className="flex flex-col gap-2 text-sm">
              {upcoming.slice(0, 3).map((one) => (
                <li key={one.id}>
                  {formatDateTime(one.start, practiceTimeZone)} · {one.practitionerName} ·{" "}
                  {one.medicalServiceName}
                </li>
              ))}
            </ul>
          )}
        </RecordSection>
      </div>
    </div>
  );
}

const coverageFieldsSchema = coverageInputSchema.pick({
  insurerId: true,
  plan: true,
  memberNumber: true,
});

const coverageFieldMessages = {
  insurerId: "Elegí la obra social o prepaga.",
  plan: "El plan es demasiado largo.",
  memberNumber: "Ingresá el número de afiliado.",
};

const coverageRefusals = {
  unauthenticated: "Tu sesión terminó. Ingresá de nuevo.",
  forbidden: "No tenés permiso para cambiar las coberturas de este paciente.",
  mustChangePassword: "Elegí una contraseña nueva para continuar.",
  invalidInput: "Revisá los datos ingresados.",
  notFound: "No encontramos esa cobertura.",
  insurerInactive: "Esa obra social o prepaga está archivada. Elegí otra.",
  hasCoverage: "El paciente ya tiene una cobertura. Editala o quitala.",
};

/** The coverage on the read view, added or edited in a dialog over it. */
function ProposedCoverage(props: {
  patientId: string;
  coverage: Coverage | null;
  insurers: Insurer[];
}) {
  const { coverage } = props;
  const dialog = useFormDialog();
  const action = useFormAction(coverageRefusals);
  const form = useAppForm({
    defaultValues: {
      insurerId: coverage?.insurerId ?? "",
      plan: coverage?.plan ?? "",
      memberNumber: coverage?.memberNumber ?? "",
    },
    onSubmit: async ({ value }) => {
      const checked = coverageFieldsSchema.safeParse(value, { reportInput: true });
      if (!checked.success) {
        dialog.showProblems(fieldProblems(checked.error.issues, messageIn(coverageFieldMessages)));
        return;
      }
      const fields = { ...checked.data, plan: checked.data.plan || null };
      const saved = await action.run(() =>
        coverage
          ? editCoverage({ data: { ...fields, coverageId: coverage.id } })
          : addPatientCoverage({ data: { ...fields, patientId: props.patientId } }),
      );
      if (saved) {
        dialog.hide();
      }
    },
  });
  return (
    <RecordSection
      title="Cobertura"
      action={
        <span className="flex items-center gap-2">
          <Badge variant="info">nuevo</Badge>
          <Button variant="outline" onClick={() => dialog.show()}>
            {coverage ? (
              <PencilIcon data-icon="inline-start" aria-hidden />
            ) : (
              <PlusIcon data-icon="inline-start" aria-hidden />
            )}
            {coverage ? "Editar" : "Agregar"}
          </Button>
        </span>
      }
    >
      {coverage ? (
        <dl className="grid gap-4 sm:grid-cols-2">
          <Detail label="Obra social o prepaga" value={coverageLabel(coverage)} />
          <Detail label="Número de afiliado" value={coverage.memberNumber} />
        </dl>
      ) : (
        <p className="text-muted-foreground text-sm">{privateCoverageLabel}</p>
      )}
      <FormDialog
        dialog={dialog}
        form={form}
        action={action}
        title={coverage ? coverageLabel(coverage) : "Agregar cobertura"}
        description="La obra social o prepaga del paciente y su número de afiliado."
        submitLabel={coverage ? "Guardar" : "Agregar cobertura"}
      >
        <form.AppField name="insurerId">
          {(field) => (
            <field.SelectField
              label="Obra social / prepaga"
              required
              placeholder="Elegí una"
              options={props.insurers.map((insurer) => ({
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
    </RecordSection>
  );
}

/** The prototype's switcher: today's page or the proposal, by button or by arrow key. */
export function PrototypeSwitcher(props: { patientId: string; variant: "propuesta" | undefined }) {
  const label =
    props.variant === "propuesta"
      ? "Propuesta: vista de lectura"
      : "Hoy: la página es el formulario";
  const other = props.variant === "propuesta" ? undefined : ("propuesta" as const);
  const link = (
    <Link
      to="/pacientes/$patientId"
      params={{ patientId: props.patientId }}
      search={{ variant: other }}
    />
  );
  return (
    <div className="bg-popover fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-lg p-1 text-sm shadow-lg ring-1 ring-foreground/10">
      <Button variant="ghost" size="icon" nativeButton={false} render={link} aria-label="Anterior">
        <ChevronLeftIcon />
      </Button>
      <span className="px-2">{label}</span>
      <Button variant="ghost" size="icon" nativeButton={false} render={link} aria-label="Siguiente">
        <ChevronRightIcon />
      </Button>
    </div>
  );
}
