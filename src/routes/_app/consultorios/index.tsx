import { DoorOpenIcon } from "lucide-react";
import { Link, createFileRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";
import * as z from "zod";

import { ActionsMenu, ArchivedBadge } from "#/components/admin-form.tsx";
import { DataTable, NoMatches, RowName, useClientDataTable } from "#/components/data-table.tsx";
import type { DataTableColumn } from "#/components/data-table.tsx";
import { EmptyState, EmptyStateLink } from "#/components/empty-state.tsx";
import {
  defaultRecordStates,
  pickedOf,
  recordStateFilter,
  recordStates,
  showsRecord,
} from "#/components/filter-groups.ts";
import { CreateButton } from "#/components/form-page.tsx";
import { PageHeader } from "#/components/page-header.tsx";
import { DropdownMenuItem } from "#/components/ui/dropdown-menu.tsx";
import { getOfficeWithRooms } from "#/server/offices.functions.ts";
import type { Office, Room } from "#/organization/offices.ts";

import { useRoomDialog } from "#/routes/_app/consultorios/-room-form.tsx";
import { RefusedPage } from "#/routes/_app/consultorios/-shared.tsx";

// The organization's rooms are the page, with its one office edited from
// `Acciones` (LEO-6's prototype pass, variant C).

export const Route = createFileRoute("/_app/consultorios/")({
  validateSearch: z.object({
    estado: z.array(z.enum(recordStates)).optional().catch(undefined),
  }),
  // PROTOTYPE LEO-37: every room, narrowed and counted in the browser.
  loader: () => getOfficeWithRooms({ data: { includeInactive: true } }),
  head: () => ({ meta: [{ title: "Consultorios · underthing" }] }),
  component: Rooms,
});

function Rooms() {
  const { viewer } = Route.useRouteContext();
  const result = Route.useLoaderData();

  if (!result.ok) {
    return <RefusedPage title="Consultorios" reason={result.reason} />;
  }
  if (!viewer.roles.includes("admin")) {
    return (
      <div className="flex flex-col gap-6">
        <RoomsHeader />
        <RoomTable rooms={result.rooms} onlyInactive={result.onlyInactive} />
      </div>
    );
  }
  return (
    <EditRooms office={result.office} rooms={result.rooms} onlyInactive={result.onlyInactive} />
  );
}

/** An admin's page: the office's data from `Acciones`, and each room in a dialog over the list. */
function EditRooms(props: { office: Office; rooms: Room[]; onlyInactive: boolean }) {
  const roomDialog = useRoomDialog(props.office.id, props.rooms);
  return (
    <div className="flex flex-col gap-6">
      <RoomsHeader
        actions={
          <>
            <ActionsMenu disabled={false}>
              <DropdownMenuItem render={<Link to="/consultorios/sede" />}>
                Datos de la sede
              </DropdownMenuItem>
            </ActionsMenu>
            <CreateButton onClick={roomDialog.create}>Nuevo consultorio</CreateButton>
          </>
        }
      />
      <RoomTable
        rooms={props.rooms}
        onlyInactive={props.onlyInactive}
        onOpen={roomDialog.edit}
        onCreate={roomDialog.create}
      />
      {roomDialog.dialog}
    </div>
  );
}

/** The page's title and the line under it. */
function RoomsHeader(props: { actions?: ReactNode }) {
  return (
    <PageHeader
      title="Consultorios"
      description="Los consultorios donde se atiende."
      actions={props.actions}
    />
  );
}

/** A room in the list, and how it opens for whoever may edit it. */
type ListedRoom = Room & { open?: () => void };

const columns: DataTableColumn<ListedRoom>[] = [
  {
    id: "name",
    header: "Nombre",
    cell: (room) => (
      <RowName
        name={room.name}
        onOpen={room.open}
        status={<ArchivedBadge active={room.active} ending="o" />}
      />
    ),
  },
];

/**
 * The rooms: for an admin, a name opens the room's dialog (`onOpen`), and
 * `onCreate` a new one's.
 */
function RoomTable(props: {
  rooms: Room[];
  onlyInactive: boolean;
  onOpen?: (room: Room) => void;
  onCreate?: () => void;
}) {
  const { rooms, onOpen } = props;
  const states = Route.useSearch().estado ?? defaultRecordStates;
  const navigate = Route.useNavigate();
  const active = rooms.filter((room) => room.active).length;
  const { table, pager, query, setQuery } = useClientDataTable({
    rows: rooms
      .filter((room) => showsRecord(states, room.active))
      .map((room) => ({ ...room, open: onOpen && (() => onOpen(room)) })),
    columns,
    getRowId: (room) => room.id,
    searchText: (room) => room.name,
  });

  return (
    <DataTable
      table={table}
      pager={pager}
      search={{
        value: query,
        onChange: setQuery,
        label: "Buscar consultorio",
        placeholder: "Buscar por nombre",
      }}
      filters={{
        groups: [
          recordStateFilter(
            states,
            { active, archived: rooms.length - active },
            { active: "Activos", archived: "Archivados" },
          ),
        ],
        onChange: (_id, values) =>
          void navigate({
            search: (prev) => ({ ...prev, estado: pickedOf(recordStates, values) }),
          }),
      }}
      noRecords={rooms.length === 0}
      empty={
        rooms.length === 0 ? (
          <NoRooms onlyInactive={props.onlyInactive} onCreate={props.onCreate} />
        ) : (
          <NoMatches icon={DoorOpenIcon} />
        )
      }
    />
  );
}

/** The room list with no records, or none active. */
function NoRooms(props: { onlyInactive: boolean; onCreate?: () => void }) {
  const canAdd = Boolean(props.onCreate);
  return (
    <EmptyState
      icon={DoorOpenIcon}
      title={props.onlyInactive ? "Sin consultorios activos" : "Sin consultorios"}
      description={
        props.onlyInactive
          ? `No hay consultorios activos. ${canAdd ? "Empezá creando uno, o mirá" : "Mirá"} los archivados.`
          : `Todavía no hay consultorios.${canAdd ? " Empezá creando el primero." : ""}`
      }
    >
      {props.onCreate && <CreateButton onClick={props.onCreate}>Nuevo consultorio</CreateButton>}
      {props.onlyInactive && (
        <EmptyStateLink
          variant={canAdd ? "outline" : "default"}
          link={<Link to="/consultorios" search={{ estado: ["archivados"] }} />}
        >
          Ver archivados
        </EmptyStateLink>
      )}
    </EmptyState>
  );
}
