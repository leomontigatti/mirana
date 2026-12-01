// PROTOTYPE LEO-37: multi-value filters with counts. Throwaway, on
// prototype/LEO-37 only.
//
// Ported from Keyframery's Filter (https://keyframery.com/docs/components/filter):
// MIT License, Copyright (c) Keyframery. Rebuilt on Base UI's Combobox and our
// tokens, its timings moved onto our 150/200/250ms scale with ease-house.

import { Combobox } from "@base-ui/react";
import { CirclePlusIcon, SearchIcon } from "lucide-react";
import { useState } from "react";

import { matchingOptions, optionSections } from "#/components/filter-groups.ts";
import type { FilterGroup, FilterOption } from "#/components/filter-groups.ts";

/** One chip per filter, its picked values as badges after a hairline. */
export function FilterBar(props: {
  groups: FilterGroup[];
  onChange: (groupId: string, values: string[]) => void;
}) {
  return props.groups
    .filter((group) => group.options.length > 0)
    .map((group) => (
      <FilterChip
        key={group.id}
        group={group}
        onChange={(values) => props.onChange(group.id, values)}
      />
    ));
}

/** Past this many picked, the badges merge into one count. */
const badgeLimit = 2;

/** The list's last row, which clears the filter instead of picking a value. */
const clearRow = "__limpiar__";

/** Past this many values, a group's list gets a search box. */
const searchableOptionCount = 7;

function FilterChip(props: { group: FilterGroup; onChange: (values: string[]) => void }) {
  const { group } = props;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const picked = group.options.filter((option) => group.values.includes(option.value));
  const hasSearch = group.options.length > searchableOptionCount;
  const options = hasSearch ? matchingOptions(group.options, query) : group.options;
  const labels = new Map(group.options.map((option) => [option.value, option.label]));
  const clearable = picked.length > 0 && !group.required;
  const clear = () => {
    props.onChange([]);
    setOpen(false);
  };

  return (
    <Combobox.Root<string, boolean>
      multiple={!group.single}
      items={[...group.options.map((option) => option.value), ...(clearable ? [clearRow] : [])]}
      itemToStringLabel={(value) => labels.get(value) ?? value}
      value={group.single ? (group.values[0] ?? null) : group.values}
      onValueChange={(next) => {
        const values = next === null ? [] : typeof next === "string" ? [next] : next;
        if (values.includes(clearRow)) {
          clear();
          return;
        }
        props.onChange(values);
      }}
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery("");
      }}
      inputValue={query}
      onInputValueChange={setQuery}
      filter={null}
      autoHighlight
    >
      <Combobox.Trigger
        aria-label={
          picked.length > 0
            ? `${group.label}: ${picked.map((option) => option.label).join(", ")}`
            : group.label
        }
        className="filter-chip text-foreground hover:bg-muted/60 data-popup-open:bg-popover data-popup-open:shadow-edge focus-visible:ring-ring/50 inline-flex h-8 shrink-0 items-center rounded-lg border border-dashed px-2.5 text-sm leading-none font-medium whitespace-nowrap outline-none select-none focus-visible:ring-3 data-popup-open:border-solid data-popup-open:border-transparent"
      >
        <CirclePlusIcon aria-hidden className="text-muted-foreground mr-1.5 size-3.5" />
        {group.label}
        {picked.length > 0 && (
          <span className="flex items-center">
            <span aria-hidden className="bg-border mx-2 h-4 w-px" />
            {picked.length > badgeLimit ? (
              <ValueBadge>
                <RollingCount value={picked.length} /> seleccionados
              </ValueBadge>
            ) : (
              picked.map((option) => <ValueBadge key={option.value}>{option.label}</ValueBadge>)
            )}
          </span>
        )}
      </Combobox.Trigger>
      <Combobox.Portal>
        <Combobox.Positioner align="start" sideOffset={6} className="isolate z-50">
          <Combobox.Popup className="filter-sheet bg-popover text-popover-foreground shadow-popover flex w-60 origin-(--transform-origin) flex-col overflow-hidden rounded-xl outline-none">
            {hasSearch && (
              <div className="text-muted-foreground flex h-10 shrink-0 items-center gap-2 border-b px-3">
                <SearchIcon aria-hidden className="size-3.5" />
                <Combobox.Input
                  aria-label={`Buscar ${group.label.toLocaleLowerCase("es")}`}
                  placeholder={group.label}
                  className="text-foreground placeholder:text-muted-foreground h-full min-w-0 flex-1 bg-transparent text-sm outline-none"
                />
              </div>
            )}
            <Combobox.List className="filter-glide relative isolate max-h-68 scroll-py-1.5 overflow-y-auto overscroll-contain p-1.5 outline-none">
              {optionSections(options).map((section) => (
                <Combobox.Group key={section.name ?? ""} items={section.options}>
                  {section.name && (
                    <Combobox.GroupLabel className="text-muted-foreground px-2 py-1.5 text-xs">
                      {section.name}
                    </Combobox.GroupLabel>
                  )}
                  {section.options.map((option) => (
                    <OptionRow key={option.value} option={option} />
                  ))}
                </Combobox.Group>
              ))}
              {clearable && options.length > 0 && (
                <>
                  <div aria-hidden className="bg-border -mx-1.5 my-1.5 h-px" />
                  <Combobox.Item
                    value={clearRow}
                    className="filter-row data-highlighted:text-accent-foreground flex min-h-8 items-center justify-center rounded-md px-2 py-1.5 text-sm font-medium outline-none select-none"
                  >
                    Limpiar filtro
                  </Combobox.Item>
                </>
              )}
            </Combobox.List>
            {options.length === 0 && (
              <p className="text-muted-foreground px-3 py-6 text-center text-sm">Sin resultados.</p>
            )}
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}

/** A picked value in the chip: it pops in from a smaller, blurred start. */
function ValueBadge(props: { children: React.ReactNode }) {
  return (
    <span className="animate-badge-in bg-secondary text-secondary-foreground ml-1 inline-flex h-5 max-w-40 items-center gap-1 truncate rounded-sm px-1.5 text-xs font-medium first:ml-0">
      {props.children}
    </span>
  );
}

/** A number that rolls up to its new value, keyed so each change replays the roll. */
function RollingCount(props: { value: number }) {
  return (
    <span className="inline-flex overflow-hidden tabular-nums">
      <span key={props.value} className="animate-count-roll">
        {props.value}
      </span>
    </span>
  );
}

/**
 * A value's row: a box that fills and draws its check when picked, the name
 * and, at the end, how many records it matches. The rows cascade in as the
 * list opens, and the highlight glides between them.
 */
function OptionRow(props: { option: FilterOption }) {
  const { option } = props;
  return (
    <Combobox.Item
      value={option.value}
      title={option.label}
      className="group/row filter-row data-highlighted:text-accent-foreground animate-filter-row relative flex min-h-8 items-center gap-2.5 rounded-md px-2 py-1.5 text-sm leading-snug outline-none select-none"
    >
      <span className="filter-box group-data-selected/row:bg-primary group-data-selected/row:text-primary-foreground group-data-selected/row:border-primary grid size-4 shrink-0 place-items-center rounded-sm border text-transparent">
        <svg
          viewBox="0 0 16 16"
          width="12"
          height="12"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <path d="m3.5 8.5 3 3 6-7" pathLength={1} className="filter-check" />
        </svg>
      </span>
      <span className="min-w-0 flex-1 truncate">{option.label}</span>
      {option.count !== undefined && (
        <span className="text-muted-foreground ml-auto pl-2 text-xs tabular-nums">
          <RollingCount value={option.count} />
        </span>
      )}
    </Combobox.Item>
  );
}
