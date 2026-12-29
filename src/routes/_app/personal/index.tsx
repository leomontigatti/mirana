import { createFileRoute } from "@tanstack/react-router";
import { PlusIcon, ShieldIcon, UserCogIcon } from "lucide-react";

import { ArchivedBadge } from "#/components/archived.tsx";
import { DataTable } from "#/components/ui/data-table.tsx";
import type { Column } from "#/components/ui/data-table.tsx";
import { HeaderButton, ListPage, RecordLink } from "#/components/ui/record-page.tsx";
import type { Filter } from "#/components/ui/use-list.ts";
import { useArchivableList } from "#/hooks/use-archivable-list.ts";
import { useDialog } from "#/hooks/use-dialog.ts";
import { roleLabels, rolesLabel } from "#/lib/staff.ts";
import type { StaffMember } from "#/organization/staff.ts";
import { getStaff } from "#/server/staff.functions.ts";

import { NewMemberDialog } from "#/routes/_app/personal/-member-forms.tsx";
import { NoStaffAccess } from "#/routes/_app/personal/-no-access.tsx";
import { shownStaff } from "#/routes/_app/personal/-refusals.ts";

export const Route = createFileRoute("/_app/personal/")({
  head: () => ({ meta: [{ title: "Personal · mirana" }] }),
  staticData: { hasOwnTopBar: true },
  loader: async () => shownStaff(await getStaff()),
  component: Staff,
});

function Staff() {
  const result = Route.useLoaderData();
  return result.ok ? <StaffList staff={result.staff} /> : <NoStaffAccess />;
}

type Row = StaffMember & { id: string };

const columns: Column<Row>[] = [
  {
    id: "name",
    header: "Nombre",
    sortBy: ({ name }) => name,
    cell: ({ memberId, name }) => (
      <RecordLink to="/personal/$memberId" params={{ memberId }}>
        {name}
      </RecordLink>
    ),
    badge: ({ active }) => <ArchivedBadge active={active} ending="o" />,
  },
  { id: "email", header: "Correo", hideOnPhone: true, cell: ({ email }) => email },
  { id: "roles", header: "Roles", cell: ({ roles }) => rolesLabel(roles) },
];

const filters: Filter<Row>[] = [
  {
    id: "role",
    label: "Rol",
    icon: ShieldIcon,
    options: Object.entries(roleLabels).map(([value, label]) => ({ value, label })),
    holds: ({ roles }, value) => roles.some((role) => role === value),
  },
];

function StaffList({ staff }: { staff: StaffMember[] }) {
  const adding = useDialog();
  // An organization always has an active admin, so the list is never empty.
  const { list } = useArchivableList({
    rows: staff.map((member) => ({ ...member, id: member.memberId })),
    columns,
    filters,
    ending: "o",
    search: {
      label: "Buscar persona",
      placeholder: "Buscar por nombre o correo",
      of: ({ name, email }) => [name, email],
    },
  });
  return (
    <ListPage
      title="Personal"
      action={<HeaderButton icon={PlusIcon} label="Nueva persona" onClick={adding.show} />}
    >
      <DataTable icon={UserCogIcon} columns={columns} {...list} />
      <NewMemberDialog {...adding.shown} />
    </ListPage>
  );
}
