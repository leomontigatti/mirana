import { Link, createFileRoute } from "@tanstack/react-router";
import { PlusIcon, TreePalmIcon } from "lucide-react";

import { EmptyRecords } from "#/components/archived.tsx";
import { RecordName } from "#/components/record-name.tsx";
import { Button } from "#/components/ui/button.tsx";
import { DataTable } from "#/components/ui/data-table.tsx";
import type { Column } from "#/components/ui/data-table.tsx";
import { EmptyState } from "#/components/ui/empty-state.tsx";
import { HeaderButton, ListPage } from "#/components/ui/record-page.tsx";
import { useList } from "#/components/ui/use-list.ts";
import { useRecordDialog } from "#/hooks/use-record-dialog.ts";
import { loaded } from "#/lib/loaded.ts";
import { rangeEntryLabel } from "#/lib/time-ranges.ts";
import type { TimeOff } from "#/organization/time-off.ts";
import { getTimeOff } from "#/server/time-off.functions.ts";

import { TimeOffDialog } from "#/routes/_app/licencias/-time-off-dialog.tsx";

export const Route = createFileRoute("/_app/licencias/")({
  head: () => ({ meta: [{ title: "Licencias · mirana" }] }),
  staticData: { hasOwnTopBar: true },
  loader: async () => loaded(await getTimeOff()),
  component: TimeOffList,
});

const startOf = ({ entry }: TimeOff) => (entry.kind === "days" ? entry.firstDate : entry.start);

function TimeOffList() {
  const { viewer } = Route.useRouteContext();
  const { timeOff, practitioners } = Route.useLoaderData();
  const { create, edit, record, shown } = useRecordDialog<TimeOff>();
  const canCreate = practitioners.length > 0;
  const columns: Column<TimeOff>[] = [
    {
      id: "practitioner",
      header: "Profesional",
      sortBy: ({ practitionerName }) => practitionerName,
      cell: (item) => (
        <RecordName
          name={item.practitionerName}
          onOpen={item.canEdit ? () => edit(item) : undefined}
        />
      ),
    },
    {
      id: "when",
      header: "Cuándo",
      sortBy: startOf,
      cell: ({ entry }) => rangeEntryLabel(entry),
    },
  ];
  const list = useList({
    rows: timeOff,
    columns,
    search: {
      label: "Buscar licencia",
      placeholder: "Buscar por profesional",
      of: ({ practitionerName }) => [practitionerName],
    },
  });
  return (
    <ListPage
      title="Licencias"
      action={canCreate && <HeaderButton icon={PlusIcon} label="Nueva licencia" onClick={create} />}
    >
      <DataTable
        icon={TreePalmIcon}
        columns={columns}
        {...list}
        empty={
          !canCreate && viewer.roles.includes("admin") ? (
            <NobodyToTakeOne />
          ) : (
            <EmptyRecords
              icon={TreePalmIcon}
              none="licencias"
              ending="a"
              createLabel="Nueva licencia"
              onCreate={canCreate ? create : undefined}
            />
          )
        }
      />
      <TimeOffDialog timeOff={record} practitioners={practitioners} {...shown} />
    </ListPage>
  );
}

/** An admin may record one for every practitioner, so with none to pick there is no practitioner yet. */
const NobodyToTakeOne = () => (
  <EmptyState
    icon={TreePalmIcon}
    title="Sin licencias"
    description="Todavía no hay licencias. Empezá agregando un profesional en Personal."
  >
    <Button render={<Link to="/personal" />}>Ir a Personal</Button>
  </EmptyState>
);
