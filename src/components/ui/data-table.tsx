import { ArrowDownIcon, ArrowUpDownIcon, ArrowUpIcon } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "#/components/ui/button.tsx";
import { EmptyState } from "#/components/ui/empty-state.tsx";
import { FilterButton } from "#/components/ui/filter-button.tsx";
import type { FilterButtonProps } from "#/components/ui/filter-button.tsx";
import { SearchInput } from "#/components/ui/search-input.tsx";
import type { SearchInputProps } from "#/components/ui/search-input.tsx";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "#/components/ui/table.tsx";

export interface Column<Row> {
  id: string;
  header: string;
  cell: (row: Row) => ReactNode;
  /** Beside the value, in the first column: the row's state, when it is out of the ordinary. */
  badge?: (row: Row) => ReactNode;
  /** What its header sorts by; none for a column that does not sort. */
  sortBy?: (row: Row) => string | number;
  /** Left out on a phone: what matters least, so the rest fits. */
  hideOnPhone?: boolean;
  /** On its header and its cells, such as how wide it is. */
  className?: string;
}

export interface Sort {
  id: string;
  direction: "ascending" | "descending";
}

/** What the table shows and what changes it: from `useList`, or from a list the server pages. */
export interface ListState<Row> {
  /** The page's rows. */
  rows: readonly Row[];
  /**
   * What takes the rows' place while they are no answer to what is asked: `null` while a server
   * searches, or an `Alert` that says why it could not.
   */
  instead?: ReactNode;
  /** There is no record at all, so nothing to search. */
  isEmpty: boolean;
  /** None for a short fixed list. */
  search?: SearchInputProps;
  filters?: readonly (FilterButtonProps & { id: string })[];
  sort?: Sort | null;
  onSort?: (id: string) => void;
  /** None for a search that stops at its best matches, which cannot count them. */
  pager?: { page: number; pageCount: number; total: number; onPageChange: (page: number) => void };
}

/** A list of records. Only the first cell's name opens one, so the rest can be selected. */
export function DataTable<Row extends { id: string }>(
  props: ListState<Row> & {
    columns: readonly Column<Row>[];
    /** The one the menu gives the concept. */
    icon: LucideIcon;
    /** What shows with no record at all: the list's own `EmptyState`. */
    empty?: ReactNode;
    /** Inside a record's card, which already frames it. */
    inCard?: boolean;
  },
) {
  const { rows, search, filters = [], pager, inCard = false } = props;
  if (props.isEmpty && props.empty) {
    return props.empty;
  }
  return (
    <div className="flex min-w-0 flex-col gap-3 has-data-[slot=empty]:flex-1">
      {(search || filters.length > 0) && (
        <div className="flex flex-wrap items-center gap-2">
          {search && <SearchInput {...search} className="sm:w-96" />}
          {filters.map(({ id, ...filter }) => (
            <FilterButton key={id} {...filter} />
          ))}
        </div>
      )}
      {props.instead !== undefined ? (
        props.instead
      ) : rows.length === 0 ? (
        <EmptyState
          icon={props.icon}
          title="Sin resultados"
          description={
            filters.length > 0
              ? "Nada coincide. Probá con otra búsqueda o quitá un filtro."
              : "Nada coincide. Probá con otra búsqueda."
          }
        />
      ) : (
        <div
          className={inCard ? undefined : "overflow-hidden rounded-xl ring-1 ring-foreground/10"}
        >
          <Rows {...props} />
        </div>
      )}
      {pager && (!inCard || pager.pageCount > 1) && <Footer shown={rows.length} {...pager} />}
    </div>
  );
}

const classOf = <Row,>({ className = "", hideOnPhone = false }: Column<Row>) =>
  hideOnPhone ? `max-sm:hidden ${className}` : className;

function Rows<Row extends { id: string }>(
  props: Pick<ListState<Row>, "onSort" | "rows" | "sort"> & { columns: readonly Column<Row>[] },
) {
  const { columns, sort, onSort } = props;
  return (
    <Table>
      <TableHeader>
        <TableRow>
          {columns.map((column) => {
            const direction = sort?.id === column.id ? sort.direction : undefined;
            return (
              <TableHead key={column.id} aria-sort={direction} className={classOf(column)}>
                {column.sortBy && onSort ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="-ms-2.5 text-sm"
                    onClick={() => onSort(column.id)}
                  >
                    {column.header}
                    <SortIcon direction={direction} />
                  </Button>
                ) : (
                  column.header
                )}
              </TableHead>
            );
          })}
        </TableRow>
      </TableHeader>
      <TableBody>
        {props.rows.map((row) => (
          <TableRow key={row.id}>
            {columns.map((column) => (
              <TableCell key={column.id} className={classOf(column)}>
                {column.badge ? (
                  <span className="flex items-center gap-2">
                    {column.cell(row)}
                    {column.badge(row)}
                  </span>
                ) : (
                  column.cell(row)
                )}
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function SortIcon({ direction }: { direction: Sort["direction"] | undefined }) {
  if (direction === undefined) {
    return <ArrowUpDownIcon aria-hidden="true" className="opacity-40" />;
  }
  return direction === "ascending" ? (
    <ArrowUpIcon aria-hidden="true" />
  ) : (
    <ArrowDownIcon aria-hidden="true" />
  );
}

function Footer(props: NonNullable<ListState<unknown>["pager"]> & { shown: number }) {
  const { shown, total, page, pageCount, onPageChange } = props;
  const count = shown === 0 ? "0" : `${shown} de ${total}`;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
      <span role="status">
        {count} {total === 1 ? "registro" : "registros"}
      </span>
      {pageCount > 1 && (
        <div className="flex items-center gap-2">
          <span>
            Página {page} de {pageCount}
          </span>
          <Button
            variant="outline"
            className="text-foreground"
            disabled={page === 1}
            onClick={() => onPageChange(page - 1)}
          >
            Anterior
          </Button>
          <Button
            variant="outline"
            className="text-foreground"
            disabled={page === pageCount}
            onClick={() => onPageChange(page + 1)}
          >
            Siguiente
          </Button>
        </div>
      )}
    </div>
  );
}
