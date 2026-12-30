import { Link, useRouteContext } from "@tanstack/react-router";
import { UserCogIcon } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { Button } from "#/components/ui/button.tsx";
import { DataTable } from "#/components/ui/data-table.tsx";
import type { Column } from "#/components/ui/data-table.tsx";
import { EmptyState } from "#/components/ui/empty-state.tsx";
import { ListPage, RecordLink } from "#/components/ui/record-page.tsx";
import { useList } from "#/components/ui/use-list.ts";
import type { SchedulePractitioner } from "#/organization/practitioners.ts";

/** Screens about practitioners, before there are any: an admin adds them in Personal. */
export function NoPractitioners() {
  const isAdmin = useRouteContext({ from: "/_app" }).viewer.roles.includes("admin");
  return (
    <EmptyState
      icon={UserCogIcon}
      title="Sin profesionales activos"
      description={`Todavía no hay profesionales activos.${isAdmin ? " Empezá agregando uno en Personal." : ""}`}
    >
      {isAdmin && <Button render={<Link to="/personal" />}>Ir a Personal</Button>}
    </EmptyState>
  );
}

/** The practitioners a screen picks from, on the way to one practitioner's page. */
export function PractitionerList(props: {
  title: string;
  icon: LucideIcon;
  to: "/horarios/$practitionerId" | "/prestaciones/$practitionerId";
  practitioners: SchedulePractitioner[];
}) {
  const columns: Column<SchedulePractitioner>[] = [
    {
      id: "name",
      header: "Profesional",
      sortBy: ({ displayName }) => displayName,
      cell: ({ id, displayName }) => (
        <RecordLink to={props.to} params={{ practitionerId: id }}>
          {displayName}
        </RecordLink>
      ),
    },
  ];
  const list = useList({
    rows: props.practitioners,
    columns,
    search: {
      label: "Buscar profesional",
      placeholder: "Buscar por nombre",
      of: ({ displayName }) => [displayName],
    },
  });
  return (
    <ListPage title={props.title}>
      <DataTable icon={props.icon} columns={columns} {...list} empty={<NoPractitioners />} />
    </ListPage>
  );
}
