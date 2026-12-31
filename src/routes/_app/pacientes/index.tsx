import { createFileRoute } from "@tanstack/react-router";
import { ArchiveIcon, PlusIcon, UserRoundXIcon, UsersIcon } from "lucide-react";
import { useState } from "react";
import * as z from "zod";

import { ArchivedBadge, EmptyRecords } from "#/components/archived.tsx";
import { PatientDialog } from "#/components/patient-dialog.tsx";
import { MorePatientMatches } from "#/components/patient-search-more.tsx";
import { patientSearchProblem } from "#/components/patient-search.ts";
import { usePatientSearch } from "#/components/use-patient-search.ts";
import type { PatientSearch } from "#/components/use-patient-search.ts";
import { Alert, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Badge } from "#/components/ui/badge.tsx";
import { DataTable } from "#/components/ui/data-table.tsx";
import type { Column, ListState } from "#/components/ui/data-table.tsx";
import { HeaderButton, ListPage, RecordLink } from "#/components/ui/record-page.tsx";
import { useDialog } from "#/hooks/use-dialog.ts";
import { useWhatsappOn } from "#/hooks/use-whatsapp-on.ts";
import { formatPhone } from "#/lib/argentine-phone.ts";
import { privateCoverageLabel } from "#/lib/coverages.ts";
import { loaded } from "#/lib/loaded.ts";
import { documentLabel, patientName, patientPageSize } from "#/lib/patients.ts";
import { listedInFull } from "#/organization/patients.ts";
import type { ListedPatient, PatientIdentity } from "#/organization/patients.ts";
import { getPatients } from "#/server/patients.functions.ts";

const load = async (list: Parameters<typeof getPatients>[0]["data"]) =>
  loaded(await getPatients({ data: list }));

export const Route = createFileRoute("/_app/pacientes/")({
  head: () => ({ meta: [{ title: "Pacientes · mirana" }] }),
  staticData: { hasOwnTopBar: true },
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
  loader: ({ deps }) => load(deps),
  component: Patients,
});

type Listed = ListedPatient | PatientIdentity;

/** The registry a page at a time, as the address says; with a search, only what the server found. */
function usePatientList(listed: Awaited<ReturnType<typeof load>>) {
  const { archivados, sinEditor } = Route.useSearch();
  const { viewer } = Route.useRouteContext();
  const navigate = Route.useNavigate();
  const [query, setQuery] = useState("");
  const search = usePatientSearch(query, {
    includeInactive: archivados === true,
    withoutActiveEditor: sinEditor === true,
  });
  const includeArchived = (included: boolean) =>
    void navigate({ search: { sinEditor, archivados: included || undefined } });
  const list: ListState<Listed> = {
    ...shownPatients(listed.patients, search),
    // With a filter on, there may be patients it leaves out.
    isEmpty: query === "" && listed.total === 0 && !sinEditor,
    search: {
      value: query,
      onChange: setQuery,
      label: "Buscar paciente",
      placeholder: "Buscar por nombre, documento o teléfono",
      isSearching: search.waiting,
    },
    filters: [
      {
        id: "archived",
        label: "Archivados",
        icon: ArchiveIcon,
        options: [{ value: "included", label: "Incluidos" }],
        value: archivados ? "included" : null,
        onPick: (value) => includeArchived(value !== null),
      },
      ...(viewer.roles.includes("admin")
        ? [
            {
              id: "editors",
              label: "Editores",
              icon: UserRoundXIcon,
              options: [{ value: "none", label: "Sin editor activo" }],
              value: sinEditor ? "none" : null,
              onPick: (value: string | null) =>
                void navigate({ search: { archivados, sinEditor: value ? true : undefined } }),
            },
          ]
        : []),
    ],
    pager: search.searching
      ? undefined
      : {
          page: listed.page,
          pageCount: Math.ceil(listed.total / patientPageSize),
          total: listed.total,
          onPageChange: (pagina) =>
            void navigate({ search: (previous) => ({ ...previous, pagina }) }),
        },
  };
  return {
    list,
    search,
    showArchived: listed.onlyInactive ? () => includeArchived(true) : undefined,
  };
}

/** The page's own rows, or only the answer to the text in the box. */
function shownPatients(
  registry: Listed[],
  search: PatientSearch,
): Pick<ListState<Listed>, "instead" | "rows"> {
  if (!search.searching) {
    return { rows: registry };
  }
  if (search.found?.ok) {
    return { rows: search.found.patients };
  }
  const problem = patientSearchProblem(search);
  return {
    rows: [],
    instead: problem && (
      <Alert variant="destructive">
        <AlertTitle>No pudimos buscar</AlertTitle>
        <AlertDescription>{search.failed ? "Probá de nuevo." : problem}</AlertDescription>
      </Alert>
    ),
  };
}

function Patients() {
  const navigate = Route.useNavigate();
  const { list, search, showArchived } = usePatientList(Route.useLoaderData());
  const { show, shown } = useDialog();
  return (
    <ListPage
      title="Pacientes"
      action={<HeaderButton icon={PlusIcon} label="Nuevo paciente" onClick={show} />}
    >
      <DataTable
        icon={UsersIcon}
        columns={columns}
        {...list}
        empty={
          <EmptyRecords
            icon={UsersIcon}
            none="pacientes"
            ending="o"
            createLabel="Nuevo paciente"
            onCreate={show}
            showArchived={showArchived}
          />
        }
      />
      <MorePatientMatches search={search} />
      <PatientDialog
        patient={null}
        onPick={({ id }) =>
          void navigate({ to: "/pacientes/$patientId", params: { patientId: id } })
        }
        {...shown}
      />
    </ListPage>
  );
}

// A patient the viewer does not edit comes by name and document only
// (docs/domain/patients.md § Editors): their other cells stay empty.
const columns: Column<Listed>[] = [
  {
    id: "name",
    header: "Nombre",
    cell: (patient) => (
      <span className="flex flex-col items-start whitespace-normal">
        <RecordLink to="/pacientes/$patientId" params={{ patientId: patient.id }}>
          {patientName(patient)}
        </RecordLink>
        {/* On a phone, in place of its column, which would not fit beside the badges. */}
        {listedInFull(patient) && (
          <span className="text-muted-foreground text-xs sm:hidden">
            {formatPhone(patient.phone)}
          </span>
        )}
      </span>
    ),
    badge: (patient) => listedInFull(patient) && <PatientStatus patient={patient} />,
  },
  {
    id: "document",
    header: "Documento",
    hideOnPhone: true,
    cell: (patient) =>
      documentLabel(patient) ?? <span className="text-muted-foreground">Sin documento</span>,
  },
  {
    id: "phone",
    header: "Teléfono",
    hideOnPhone: true,
    cell: (patient) => listedInFull(patient) && formatPhone(patient.phone),
  },
  {
    id: "insurer",
    header: "Obra social",
    hideOnPhone: true,
    cell: (patient) => listedInFull(patient) && (patient.insurerName ?? privateCoverageLabel),
  },
];

const PatientStatus = ({ patient }: { patient: ListedPatient }) => (
  <>
    <ArchivedBadge active={patient.active} ending="o" />
    {patient.incompletePatient && <Badge variant="warning">Incompleto</Badge>}
    {!patient.whatsappConsent && <NoWhatsappBadge />}
  </>
);

/** `Sin WhatsApp`, for a patient who turned it off; none while the deployment has WhatsApp off. */
const NoWhatsappBadge = () => useWhatsappOn() && <Badge variant="info">Sin WhatsApp</Badge>;
