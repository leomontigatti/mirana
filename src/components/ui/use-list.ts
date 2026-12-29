import { useState } from "react";

import { matchesOption } from "#/components/ui/combobox-text.ts";
import type { Column, ListState, Sort } from "#/components/ui/data-table.tsx";
import type { FilterButtonProps, FilterOption } from "#/components/ui/filter-button.tsx";

const pageSize = 25;

export interface Filter<Row> extends Pick<
  FilterButtonProps,
  "icon" | "label" | "options" | "required"
> {
  id: string;
  /** Whether a row stays when the filter is set to `value`. */
  holds: (row: Row, value: string) => boolean;
  /** Whether a row stays while it is off, such as only what is not archived. Without it, every one does. */
  holdsWhenOff?: (row: Row) => boolean;
}

/** Each value once, in order, as a filter's options. */
export const optionsOf = (options: readonly FilterOption[]) =>
  [...new Map(options.map((option) => [option.value, option])).values()].toSorted((one, other) =>
    one.label.localeCompare(other.label, "es"),
  );

/** A `DataTable`'s state for a list that is here whole: searched, filtered, sorted and paged. */
export function useList<Row>(list: {
  rows: readonly Row[];
  columns: readonly Column<Row>[];
  search?: {
    label: string;
    placeholder: string;
    /** What a row is found by. */
    of: (row: Row) => (string | null)[];
  };
  filters?: readonly Filter<Row>[];
}): ListState<Row> {
  const { columns, search, filters = [] } = list;
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<Record<string, string | null>>({});
  const [sort, setSort] = useState<Sort | null>(null);
  const [page, setPage] = useState(1);
  /** What a filter is set to, while a record still has it. */
  const valueOf = ({ id, options }: Filter<Row>) =>
    options.find(({ value }) => value === picked[id])?.value ?? null;
  // A value no record has any more is dropped: it would filter again when one has it.
  const gone = filters.find((filter) => valueOf(filter) !== (picked[filter.id] ?? null));
  if (gone) {
    setPicked({ ...picked, [gone.id]: null });
  }

  const found = list.rows.filter(
    (row) =>
      (!search ||
        matchesOption(
          search.of(row).filter((text) => text !== null),
          query,
        )) &&
      filters.every((filter) => {
        const value = valueOf(filter);
        return value === null ? (filter.holdsWhenOff?.(row) ?? true) : filter.holds(row, value);
      }),
  );
  const sortBy = columns.find(({ id }) => id === sort?.id)?.sortBy;
  const rows = sort && sortBy ? sorted(found, sortBy, sort.direction) : found;
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  // Rows can leave while the last page is open, and it stays left when they are back.
  if (page > pageCount) {
    setPage(pageCount);
  }
  return {
    rows: rows.slice((page - 1) * pageSize, page * pageSize),
    isEmpty: list.rows.length === 0,
    search: search && {
      label: search.label,
      placeholder: search.placeholder,
      value: query,
      onChange: (value) => {
        setQuery(value);
        setPage(1);
      },
    },
    filters: filters.map((filter) => ({
      id: filter.id,
      label: filter.label,
      icon: filter.icon,
      options: filter.options,
      required: filter.required,
      value: valueOf(filter),
      onPick: (value) => {
        setPicked({ ...picked, [filter.id]: value });
        setPage(1);
      },
    })),
    sort,
    onSort: (id) => {
      setSort(nextSort(sort, id));
      setPage(1);
    },
    pager: { page, pageCount, total: rows.length, onPageChange: setPage },
  };
}

/** A header's presses: up, down, then the list's own order. */
function nextSort(sort: Sort | null, id: string): Sort | null {
  if (sort?.id !== id) {
    return { id, direction: "ascending" };
  }
  return sort.direction === "ascending" ? { id, direction: "descending" } : null;
}

function sorted<Row>(
  rows: readonly Row[],
  sortBy: (row: Row) => string | number,
  direction: Sort["direction"],
) {
  const turn = direction === "ascending" ? 1 : -1;
  return rows.toSorted((one, other) => turn * compared(sortBy(one), sortBy(other)));
}

const compared = (one: string | number, other: string | number) =>
  typeof one === "number" && typeof other === "number"
    ? one - other
    : String(one).localeCompare(String(other), "es", { numeric: true });
