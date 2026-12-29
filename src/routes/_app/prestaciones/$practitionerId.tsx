import { createFileRoute } from "@tanstack/react-router";
import { PlusIcon, StethoscopeIcon } from "lucide-react";

import { ArchivedBadge, EmptyRecords } from "#/components/archived.tsx";
import { RecordName } from "#/components/record-name.tsx";
import { DataTable } from "#/components/ui/data-table.tsx";
import type { Column } from "#/components/ui/data-table.tsx";
import { MissingRecord } from "#/components/ui/page-notice.tsx";
import { HeaderButton, ListPage } from "#/components/ui/record-page.tsx";
import { useArchivableList } from "#/hooks/use-archivable-list.ts";
import { useRecordDialog } from "#/hooks/use-record-dialog.ts";
import { durationLabel } from "#/lib/hour-choices.ts";
import { loadedOrMissing } from "#/lib/loaded.ts";
import type { MedicalService } from "#/organization/medical-services.ts";
import { getMedicalServices } from "#/server/medical-services.functions.ts";

import { MedicalServiceDialog } from "#/routes/_app/prestaciones/-medical-service-dialog.tsx";

const load = async (practitionerId: string) =>
  loadedOrMissing(await getMedicalServices({ data: { practitionerId, includeInactive: true } }));

export const Route = createFileRoute("/_app/prestaciones/$practitionerId")({
  head: () => ({ meta: [{ title: "Prestaciones · mirana" }] }),
  staticData: { hasOwnTopBar: true },
  loader: ({ params }) => load(params.practitionerId),
  component: PractitionerPage,
});

const parent = { label: "Prestaciones", to: "/prestaciones" } as const;

function PractitionerPage() {
  const result = Route.useLoaderData();
  return result ? (
    // Another practitioner's start anew, with no dialog left open.
    <MedicalServices key={result.practitioner.id} {...result} />
  ) : (
    <MissingRecord title="No encontramos a este profesional" list={parent} />
  );
}

const createLabel = "Nueva prestación";

function MedicalServices(props: NonNullable<Awaited<ReturnType<typeof load>>>) {
  const { practitioner, medicalServices, templates, canEdit } = props;
  const { create, edit, record, shown } = useRecordDialog<MedicalService>();
  const columns: Column<MedicalService>[] = [
    {
      id: "name",
      header: "Nombre",
      sortBy: ({ name }) => name,
      cell: (medicalService) => (
        <RecordName
          name={medicalService.name}
          onOpen={canEdit ? () => edit(medicalService) : undefined}
        />
      ),
      badge: ({ active }) => <ArchivedBadge active={active} ending="a" />,
    },
    {
      id: "duration",
      header: "Duración",
      sortBy: ({ durationMinutes }) => durationMinutes,
      cell: ({ durationMinutes }) => durationLabel(durationMinutes),
    },
  ];
  const { list, showArchived } = useArchivableList({
    rows: medicalServices,
    columns,
    ending: "a",
    search: {
      label: "Buscar prestación",
      placeholder: "Buscar por nombre",
      of: ({ name }) => [name],
    },
  });
  return (
    <ListPage
      title={practitioner.displayName}
      parent={parent}
      action={canEdit && <HeaderButton icon={PlusIcon} label={createLabel} onClick={create} />}
    >
      <DataTable
        icon={StethoscopeIcon}
        columns={columns}
        {...list}
        empty={
          <EmptyRecords
            icon={StethoscopeIcon}
            none="prestaciones"
            ending="a"
            createLabel={createLabel}
            onCreate={canEdit ? create : undefined}
            showArchived={showArchived}
          />
        }
      />
      {canEdit && (
        <MedicalServiceDialog
          practitionerId={practitioner.id}
          templates={templates}
          medicalService={record}
          {...shown}
        />
      )}
    </ListPage>
  );
}
