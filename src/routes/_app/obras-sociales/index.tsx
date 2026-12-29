import { createFileRoute } from "@tanstack/react-router";
import { PlusIcon, ShieldIcon } from "lucide-react";

import { ArchivedBadge, EmptyRecords } from "#/components/archived.tsx";
import { RecordName } from "#/components/record-name.tsx";
import { DataTable } from "#/components/ui/data-table.tsx";
import type { Column } from "#/components/ui/data-table.tsx";
import { HeaderButton, ListPage } from "#/components/ui/record-page.tsx";
import { useArchivableList } from "#/hooks/use-archivable-list.ts";
import { useRecordDialog } from "#/hooks/use-record-dialog.ts";
import { insurerKindLabels } from "#/lib/coverages.ts";
import { loaded } from "#/lib/loaded.ts";
import type { Insurer } from "#/organization/insurers.ts";
import { getInsurers } from "#/server/insurers.functions.ts";

import { InsurerDialog } from "#/routes/_app/obras-sociales/-insurer-dialog.tsx";

export const Route = createFileRoute("/_app/obras-sociales/")({
  head: () => ({ meta: [{ title: "Obras sociales · mirana" }] }),
  staticData: { hasOwnTopBar: true },
  loader: async () => loaded(await getInsurers({ data: { includeInactive: true } })),
  component: Insurers,
});

const createLabel = "Nueva obra social o prepaga";

function Insurers() {
  const { viewer } = Route.useRouteContext();
  const { insurers } = Route.useLoaderData();
  const { create, edit, record, shown } = useRecordDialog<Insurer>();
  const isAdmin = viewer.roles.includes("admin");
  const columns: Column<Insurer>[] = [
    {
      id: "name",
      header: "Nombre",
      sortBy: ({ name }) => name,
      cell: (insurer) => (
        <RecordName name={insurer.name} onOpen={isAdmin ? () => edit(insurer) : undefined} />
      ),
      badge: ({ active }) => <ArchivedBadge active={active} ending="a" />,
    },
    {
      id: "kind",
      header: "Tipo",
      sortBy: ({ kind }) => insurerKindLabels[kind],
      cell: ({ kind }) => insurerKindLabels[kind],
    },
  ];
  const { list, showArchived } = useArchivableList({
    rows: insurers,
    columns,
    ending: "a",
    search: {
      label: "Buscar obra social o prepaga",
      placeholder: "Buscar por nombre",
      of: ({ name }) => [name],
    },
  });
  return (
    <ListPage
      title="Obras sociales"
      action={isAdmin && <HeaderButton icon={PlusIcon} label={createLabel} onClick={create} />}
    >
      <DataTable
        icon={ShieldIcon}
        columns={columns}
        {...list}
        empty={
          <EmptyRecords
            icon={ShieldIcon}
            none="obras sociales ni prepagas"
            ending="a"
            createLabel={createLabel}
            onCreate={isAdmin ? create : undefined}
            showArchived={showArchived}
          />
        }
      />
      {isAdmin && <InsurerDialog insurer={record} {...shown} />}
    </ListPage>
  );
}
