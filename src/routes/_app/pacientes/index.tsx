import { UserRoundXIcon, UsersIcon } from "lucide-react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import * as z from "zod";

import { DataTable, RowName, useServerDataTable } from "#/components/data-table.tsx";
import type { DataTableColumn } from "#/components/data-table.tsx";
import { EmptyState, EmptyStateLink } from "#/components/empty-state.tsx";
import { includesArchivedPick, archivedFilter } from "#/components/filter-groups.ts";
import type { FilterGroup } from "#/components/filter-groups.ts";
import { ErrorAlert, RefusalMessage } from "#/components/admin-form.tsx";
import { ArchivedBadge } from "#/components/archived.tsx";
import { CreateButton } from "#/components/form-page.tsx";
import { PageHeader } from "#/components/page-header.tsx";
import { patientRefusalMessages } from "#/components/patient-save.ts";
import { MorePatientMatches } from "#/components/patient-search-more.tsx";
import { patientSearchProblem } from "#/components/patient-search.ts";
import { usePatientSearch } from "#/components/use-patient-search.ts";
import type { PatientSearch } from "#/components/use-patient-search.ts";
import { Badge } from "#/components/shadcn/badge.tsx";
import { useWhatsappOn } from "#/hooks/use-whatsapp-on.ts";
import { documentLabel, patientName, patientPageSize } from "#/lib/patients.ts";
import { getPatients } from "#/server/patients.functions.ts";
import { listedInFull } from "#/organization/patients.ts";
import type { ListedPatient, PatientIdentity, PatientPage } from "#/organization/patients.ts";

export const Route = createFileRoute("/_app/pacientes/")({
  head: () => ({ meta: [{ title: "Pacientes · mirana" }] }),
  // The search text stays out of the address: a URL ends up in proxy logs and
  // the browser's history, and patient data must not.
  validateSearch: z.object({
    archivados: z.boolean().optional().catch(undefined),
    // An admin's: the patients with no active editor, to give each one.
    sinEditor: z.boolean().optional().catch(undefined),
    pagina: z.number().int().positive().optional().catch(undefined),
  }),
  loaderDeps: ({ search }) => ({
    includeInactive: search.archivados ?? false,
    withoutActiveEditor: search.sinEditor ?? false,
    page: search.pagina,
  }),
  loader: ({ deps }) => getPatients({ data: deps }),
  component: Patients,
});

function Patients() {
  const result = Route.useLoaderData();
  if (!result.ok) {
    return <RefusalMessage message={patientRefusalMessages[result.reason]} />;
  }
  return <Registry listed={result} />;
}

/** The registry's page with no search; with one, only what it found. */
function shownPatients(listed: PatientPage, { searching, found }: PatientSearch) {
  if (!searching) {
    return listed.patients;
  }
  return found?.ok ? found.patients : [];
}

function Registry({ listed }: { listed: PatientPage }) {
  const { archivados, sinEditor } = Route.useSearch();
  const { viewer } = Route.useRouteContext();
  const navigate = Route.useNavigate();
  const [query, setQuery] = useState("");
  const search = usePatientSearch(query, {
    includeInactive: archivados === true,
    withoutActiveEditor: sinEditor === true,
  });
  const table = useServerDataTable({
    rows: shownPatients(listed, search),
    columns,
    getRowId: (patient) => patient.id,
  });
  const pager = {
    page: listed.page,
    pageCount: Math.ceil(listed.total / patientPageSize),
    total: listed.total,
    onPageChange: (pagina: number) =>
      void navigate({ search: (previous) => ({ ...previous, pagina }) }),
  };
  const changeFilter = (id: string, value: string | null) =>
    void navigate({
      search: (previous) => ({
        archivados: id === "archivados" ? includesArchivedPick(value) : previous.archivados,
        sinEditor: id === "editores" ? withoutEditorPick(value) : previous.sinEditor,
      }),
    });
  const filterGroups = [
    archivedFilter(archivados, { group: "Archivados", included: "Incluidos" }),
    ...(viewer.roles.includes("admin") ? [editorFilter(sinEditor)] : []),
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        actions={
          <CreateButton can link={<Link to="/pacientes/nuevo" />}>
            Nuevo paciente
          </CreateButton>
        }
      />
      <div className="flex flex-col gap-3 has-data-[slot=empty]:flex-1">
        <DataTable
          table={table}
          search={{
            value: query,
            onChange: setQuery,
            label: "Buscar paciente",
            placeholder: "Buscar por nombre, documento o teléfono",
            loading: search.waiting,
          }}
          filters={{
            groups: filterGroups,
            onPick: changeFilter,
            onRemove: (id) => changeFilter(id, null),
          }}
          pager={search.searching ? undefined : pager}
          noRecords={!search.searching && listed.total === 0}
          empty={
            <NoPatients
              search={search}
              archivados={archivados}
              withoutEditor={sinEditor === true}
              onlyInactive={listed.onlyInactive}
            />
          }
        />
        <MorePatientMatches search={search} />
      </div>
    </div>
  );
}

/** `Editores`, an admin's filter: applied, the list shows only the patients with no active editor. */
function editorFilter(withoutEditor: boolean | undefined): FilterGroup {
  return {
    id: "editores",
    label: "Editores",
    icon: UserRoundXIcon,
    value: withoutEditor ? "ninguno" : null,
    options: [{ value: "ninguno", label: "Sin editor activo" }],
  };
}

const withoutEditorPick = (value: string | null) => (value === "ninguno" ? true : undefined);

function NoPatients(props: {
  search: PatientSearch;
  archivados?: boolean;
  withoutEditor: boolean;
  onlyInactive: boolean;
}) {
  const { search, archivados } = props;
  const problem = patientSearchProblem(search);
  if (problem) {
    return <ErrorAlert message={problem} />;
  }
  // Beside "Nuevo paciente" it is the second action, so outline; alone, the main one.
  const showInactive = (variant: "default" | "outline") =>
    !archivados && (
      <EmptyStateLink
        variant={variant}
        link={
          <Link
            to="/pacientes"
            search={{ archivados: true, sinEditor: props.withoutEditor || undefined }}
          />
        }
      >
        Ver archivados
      </EmptyStateLink>
    );
  if (!search.searching && props.withoutEditor) {
    return (
      <EmptyState
        icon={UsersIcon}
        title="Ningún paciente sin editor activo"
        description={
          props.onlyInactive
            ? "Los pacientes sin editor activo están archivados."
            : "Cada paciente tiene al menos un editor activo."
        }
      >
        {props.onlyInactive && showInactive("default")}
        <EmptyStateLink
          variant={props.onlyInactive ? "outline" : "default"}
          link={<Link to="/pacientes" search={{ archivados }} />}
        >
          Ver todos los pacientes
        </EmptyStateLink>
      </EmptyState>
    );
  }
  if (!search.searching) {
    return (
      <EmptyState
        icon={UsersIcon}
        title={props.onlyInactive ? "Sin pacientes activos" : "Sin pacientes"}
        description={
          props.onlyInactive
            ? "No hay pacientes activos. Empezá registrando uno, o mirá los archivados."
            : "Todavía no hay pacientes. Empezá registrando el primero."
        }
      >
        <CreateButton link={<Link to="/pacientes/nuevo" />}>Nuevo paciente</CreateButton>
        {props.onlyInactive && showInactive("outline")}
      </EmptyState>
    );
  }
  if (!search.found) {
    return null;
  }
  return (
    <EmptyState
      icon={UsersIcon}
      title="Ningún paciente coincide con la búsqueda"
      description="Probá con otro nombre, documento o teléfono."
    >
      {showInactive("default")}
    </EmptyState>
  );
}

// A patient the viewer does not edit comes by name and document only
// (docs/domain/patients.md § Editors): their other cells stay empty.
const columns: DataTableColumn<ListedPatient | PatientIdentity>[] = [
  {
    id: "name",
    header: "Nombre",
    cell: (patient) => (
      <RowName
        name={patientName(patient)}
        link={{ to: "/pacientes/$patientId", params: { patientId: patient.id } }}
        status={listedInFull(patient) && <PatientStatus patient={patient} />}
      />
    ),
  },
  {
    id: "document",
    header: "Documento",
    cell: (patient) => documentLabel(patient) ?? "Sin documento",
  },
  {
    id: "phone",
    header: "Teléfono",
    cell: (patient) => listedInFull(patient) && patient.phone,
  },
  {
    id: "insurer",
    header: "Obra social",
    cell: (patient) => listedInFull(patient) && (patient.insurerName ?? "Particular"),
  },
];

function PatientStatus({ patient }: { patient: ListedPatient }) {
  return (
    <>
      <ArchivedBadge active={patient.active} ending="o" />
      {patient.incompletePatient && <Badge variant="warning">Incompleto</Badge>}
      {!patient.whatsappConsent && <NoWhatsappBadge />}
    </>
  );
}

/** `Sin WhatsApp`, for a patient who turned it off; none while the deployment has WhatsApp off. */
function NoWhatsappBadge() {
  const whatsappOn = useWhatsappOn();
  return whatsappOn && <Badge variant="info">Sin WhatsApp</Badge>;
}
