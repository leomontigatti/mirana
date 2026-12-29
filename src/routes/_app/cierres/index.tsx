import { createFileRoute } from "@tanstack/react-router";
import { CalendarXIcon, PlusIcon } from "lucide-react";

import { EmptyRecords } from "#/components/archived.tsx";
import { RecordName } from "#/components/record-name.tsx";
import { DataTable } from "#/components/ui/data-table.tsx";
import type { Column } from "#/components/ui/data-table.tsx";
import { HeaderButton, ListPage } from "#/components/ui/record-page.tsx";
import { useList } from "#/components/ui/use-list.ts";
import { useRecordDialog } from "#/hooks/use-record-dialog.ts";
import { loaded } from "#/lib/loaded.ts";
import { rangeEntryLabel } from "#/lib/time-ranges.ts";
import type { Closure } from "#/organization/closures.ts";
import { getClosures } from "#/server/closures.functions.ts";

import { ClosureDialog } from "#/routes/_app/cierres/-closure-dialog.tsx";

export const Route = createFileRoute("/_app/cierres/")({
  head: () => ({ meta: [{ title: "Cierres · mirana" }] }),
  staticData: { hasOwnTopBar: true },
  loader: async () => loaded(await getClosures()),
  component: Closures,
});

const startOf = ({ entry }: Closure) => (entry.kind === "days" ? entry.firstDate : entry.start);

function Closures() {
  const { closures, canEdit } = Route.useLoaderData();
  const { create, edit, record, shown } = useRecordDialog<Closure>();
  const columns: Column<Closure>[] = [
    {
      id: "when",
      header: "Cuándo",
      sortBy: startOf,
      cell: (closure) => (
        <RecordName
          name={rangeEntryLabel(closure.entry)}
          onOpen={canEdit ? () => edit(closure) : undefined}
        />
      ),
    },
  ];
  const list = useList({
    rows: closures,
    columns,
    search: {
      label: "Buscar cierre",
      placeholder: "Buscar por fecha",
      of: ({ entry }) => [rangeEntryLabel(entry)],
    },
  });
  return (
    <ListPage
      title="Cierres"
      action={canEdit && <HeaderButton icon={PlusIcon} label="Nuevo cierre" onClick={create} />}
    >
      <DataTable
        icon={CalendarXIcon}
        columns={columns}
        {...list}
        empty={
          <EmptyRecords
            icon={CalendarXIcon}
            none="cierres"
            ending="o"
            createLabel="Nuevo cierre"
            onCreate={canEdit ? create : undefined}
          />
        }
      />
      {canEdit && <ClosureDialog closure={record} {...shown} />}
    </ListPage>
  );
}
