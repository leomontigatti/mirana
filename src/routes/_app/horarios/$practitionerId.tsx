import { Link, createFileRoute } from "@tanstack/react-router";
import { ClockIcon, PlusIcon } from "lucide-react";

import { EmptyRecords } from "#/components/archived.tsx";
import { RecordName } from "#/components/record-name.tsx";
import { Badge } from "#/components/ui/badge.tsx";
import { Button } from "#/components/ui/button.tsx";
import { DataTable } from "#/components/ui/data-table.tsx";
import type { Column } from "#/components/ui/data-table.tsx";
import { EmptyState } from "#/components/ui/empty-state.tsx";
import { MissingRecord } from "#/components/ui/page-notice.tsx";
import { HeaderButton, ListPage } from "#/components/ui/record-page.tsx";
import { useList } from "#/components/ui/use-list.ts";
import { useRecordDialog } from "#/hooks/use-record-dialog.ts";
import { practiceTimeZone } from "#/lib/dates.ts";
import { loadedOrMissing } from "#/lib/loaded.ts";
import { scheduleState, today, validityLabel, weekdaysLabel } from "#/lib/schedules.ts";
import type { Schedule } from "#/organization/schedules.ts";
import { getSchedules } from "#/server/schedules.functions.ts";

import { ScheduleDialog } from "#/routes/_app/horarios/-schedule-dialog.tsx";

const load = async (practitionerId: string) =>
  loadedOrMissing(await getSchedules({ data: { practitionerId } }));

export const Route = createFileRoute("/_app/horarios/$practitionerId")({
  head: () => ({ meta: [{ title: "Horarios · mirana" }] }),
  staticData: { hasOwnTopBar: true },
  loader: ({ params }) => load(params.practitionerId),
  component: PractitionerPage,
});

const parent = { label: "Horarios", to: "/horarios" } as const;

function PractitionerPage() {
  const result = Route.useLoaderData();
  return result ? (
    // Another practitioner's start anew, with no dialog left open.
    <Schedules key={result.practitioner.id} {...result} />
  ) : (
    <MissingRecord title="No encontramos a este profesional" list={parent} />
  );
}

function Schedules(props: NonNullable<Awaited<ReturnType<typeof load>>>) {
  const { practitioner, rooms } = props;
  const { viewer } = Route.useRouteContext();
  const { create, edit, record, shown } = useRecordDialog<Schedule>();
  const canEdit = practitioner.canEdit && practitioner.active;
  const now = today(practiceTimeZone);
  const hasEnded = (schedule: Schedule) => scheduleState(schedule, now).ended;
  const columns: Column<Schedule>[] = [
    {
      id: "weekdays",
      header: "Días",
      cell: (schedule) => (
        <span className="flex flex-col items-start whitespace-normal">
          <RecordName
            name={weekdaysLabel(schedule.weekdays)}
            onOpen={canEdit && !hasEnded(schedule) ? () => edit(schedule) : undefined}
          />
          {/* On a phone, in place of their columns: not everyone can open it to see them. */}
          <span className="text-muted-foreground text-xs sm:hidden">{schedule.roomName}</span>
          <span className="text-muted-foreground text-xs sm:hidden">{validityLabel(schedule)}</span>
        </span>
      ),
      badge: (schedule) => hasEnded(schedule) && <Badge variant="secondary">Terminado</Badge>,
    },
    {
      id: "hours",
      header: "Horario",
      cell: ({ startTime, endTime }) => `${startTime} a ${endTime}`,
    },
    { id: "room", header: "Consultorio", hideOnPhone: true, cell: ({ roomName }) => roomName },
    { id: "validity", header: "Vigencia", hideOnPhone: true, cell: validityLabel },
  ];
  const { search: _short, ...list } = useList({
    // What has ended goes last: every change of one leaves another.
    rows: props.schedules.toSorted((one, other) => +hasEnded(one) - +hasEnded(other)),
    columns,
  });
  return (
    <ListPage
      title={practitioner.displayName}
      parent={parent}
      action={canEdit && <HeaderButton icon={PlusIcon} label="Nuevo horario" onClick={create} />}
    >
      <DataTable
        icon={ClockIcon}
        columns={columns}
        {...list}
        empty={
          canEdit && rooms.length === 0 ? (
            <NoRooms isAdmin={viewer.roles.includes("admin")} />
          ) : (
            <EmptyRecords
              icon={ClockIcon}
              none="horarios"
              ending="o"
              createLabel="Nuevo horario"
              onCreate={canEdit ? create : undefined}
            />
          )
        }
      />
      {canEdit && (
        <ScheduleDialog
          practitionerId={practitioner.id}
          rooms={rooms}
          schedule={record}
          {...shown}
        />
      )}
    </ListPage>
  );
}

/** A schedule needs an active room, so with none that comes first. */
const NoRooms = ({ isAdmin }: { isAdmin: boolean }) => (
  <EmptyState
    icon={ClockIcon}
    title="Sin horarios"
    description={`Todavía no hay horarios, y antes hace falta un consultorio activo.${isAdmin ? " Empezá agregándolo en Consultorios." : ""}`}
  >
    {isAdmin && <Button render={<Link to="/consultorios" />}>Ir a Consultorios</Button>}
  </EmptyState>
);
