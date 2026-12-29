import { ArchiveIcon } from "lucide-react";

import type { ListState } from "#/components/ui/data-table.tsx";
import { useList } from "#/components/ui/use-list.ts";

const filterId = "archived";

/**
 * `useList` for records that are archived: it shows the active ones, and an `Archivados` or
 * `Archivadas` filter, by the noun's `ending`, adds the rest. When there are records and all are
 * archived it is empty too, and `showArchived` adds them.
 */
export function useArchivableList<Row extends { active: boolean }>({
  ending,
  filters = [],
  ...list
}: Parameters<typeof useList<Row>>[0] & { ending: "a" | "o" }): {
  list: ListState<Row>;
  showArchived?: () => void;
} {
  const state = useList({
    ...list,
    filters: [
      ...filters,
      {
        id: filterId,
        label: `Archivad${ending}s`,
        icon: ArchiveIcon,
        options: [{ value: "included", label: `Incluid${ending}s` }],
        holds: () => true,
        holdsWhenOff: ({ active }) => active,
      },
    ],
  });
  const filter = state.filters?.find(({ id }) => id === filterId);
  const hidesAll =
    list.rows.length > 0 && list.rows.every(({ active }) => !active) && filter?.value === null;
  return hidesAll
    ? { list: { ...state, isEmpty: true }, showArchived: () => filter.onPick("included") }
    : { list: state };
}
