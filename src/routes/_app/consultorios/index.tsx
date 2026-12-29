import { createFileRoute } from "@tanstack/react-router";
import { BuildingIcon, DoorOpenIcon, PlusIcon } from "lucide-react";

import { ArchivedBadge, EmptyRecords } from "#/components/archived.tsx";
import { RecordName } from "#/components/record-name.tsx";
import { DataTable } from "#/components/ui/data-table.tsx";
import type { Column } from "#/components/ui/data-table.tsx";
import { DropdownMenuItem } from "#/components/ui/dropdown-menu.tsx";
import { ActionsMenu, HeaderButton, ListPage } from "#/components/ui/record-page.tsx";
import { useArchivableList } from "#/hooks/use-archivable-list.ts";
import { useDialog } from "#/hooks/use-dialog.ts";
import { useRecordDialog } from "#/hooks/use-record-dialog.ts";
import { loaded } from "#/lib/loaded.ts";
import type { Office, Room } from "#/organization/offices.ts";
import { getOfficeWithRooms } from "#/server/offices.functions.ts";

import { OfficeDialog } from "#/routes/_app/consultorios/-office-dialog.tsx";
import { RoomDialog } from "#/routes/_app/consultorios/-room-dialog.tsx";

export const Route = createFileRoute("/_app/consultorios/")({
  head: () => ({ meta: [{ title: "Consultorios · mirana" }] }),
  staticData: { hasOwnTopBar: true },
  loader: async () => loaded(await getOfficeWithRooms({ data: { includeInactive: true } })),
  component: Rooms,
});

function Rooms() {
  const { viewer } = Route.useRouteContext();
  const { office, rooms } = Route.useLoaderData();
  return viewer.roles.includes("admin") ? (
    <EditableRooms office={office} rooms={rooms} />
  ) : (
    <ListPage title="Consultorios">
      <RoomTable rooms={rooms} />
    </ListPage>
  );
}

/** An admin's page: each room in a dialog over the list, and the office's from `Acciones`. */
function EditableRooms({ office, rooms }: { office: Office; rooms: Room[] }) {
  const { create, edit, record, shown } = useRecordDialog<Room>();
  const editingOffice = useDialog();
  return (
    <ListPage
      title="Consultorios"
      action={
        <>
          <ActionsMenu>
            <DropdownMenuItem value="office" onClick={editingOffice.show}>
              <BuildingIcon aria-hidden="true" /> Datos de la sede
            </DropdownMenuItem>
          </ActionsMenu>
          <HeaderButton icon={PlusIcon} label="Nuevo consultorio" onClick={create} />
        </>
      }
    >
      <RoomTable rooms={rooms} onOpen={edit} onCreate={create} />
      <RoomDialog officeId={office.id} room={record} {...shown} />
      <OfficeDialog office={office} {...editingOffice.shown} />
    </ListPage>
  );
}

function RoomTable(props: {
  rooms: Room[];
  /** Both are an admin's alone. */
  onOpen?: (room: Room) => void;
  onCreate?: () => void;
}) {
  const { rooms, onOpen } = props;
  const columns: Column<Room>[] = [
    {
      id: "name",
      header: "Nombre",
      sortBy: ({ name }) => name,
      cell: (room) => <RecordName name={room.name} onOpen={onOpen && (() => onOpen(room))} />,
      badge: ({ active }) => <ArchivedBadge active={active} ending="o" />,
    },
  ];
  const { list, showArchived } = useArchivableList({
    rows: rooms,
    columns,
    ending: "o",
    search: {
      label: "Buscar consultorio",
      placeholder: "Buscar por nombre",
      of: ({ name }) => [name],
    },
  });
  return (
    <DataTable
      icon={DoorOpenIcon}
      columns={columns}
      {...list}
      empty={
        <EmptyRecords
          icon={DoorOpenIcon}
          none="consultorios"
          ending="o"
          createLabel="Nuevo consultorio"
          onCreate={props.onCreate}
          showArchived={showArchived}
        />
      }
    />
  );
}
