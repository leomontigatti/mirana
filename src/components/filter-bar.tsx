// PROTOTYPE LEO-37: multi-value filters with counts. Throwaway, on
// prototype/LEO-37 only. Parts and motion after Keyframery's Filter
// (https://keyframery.com/docs/components/filter), MIT, © Keyframery; rebuilt on
// our Base UI components, timings on our 150/200/250ms scale with ease-house.

import { CirclePlusIcon } from "lucide-react";
import { useRef, useState } from "react";
import type { KeyboardEvent } from "react";

import { matchingOptions, optionSections } from "#/components/filter-groups.ts";
import type { FilterGroup, FilterOption } from "#/components/filter-groups.ts";
import { Badge } from "#/components/ui/badge.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Popover, PopoverContent, PopoverTrigger } from "#/components/ui/popover.tsx";
import { Separator } from "#/components/ui/separator.tsx";

/** One button per filter, its picked values as badges. */
export function FilterBar(props: {
  groups: FilterGroup[];
  onChange: (groupId: string, values: string[]) => void;
}) {
  return props.groups
    .filter((group) => group.options.length > 0)
    .map((group) => (
      <FilterButton
        key={group.id}
        group={group}
        onChange={(values) => props.onChange(group.id, values)}
      />
    ));
}

/** Past this many picked, the badges merge into one count. */
const badgeLimit = 2;

function FilterButton(props: { group: FilterGroup; onChange: (values: string[]) => void }) {
  const { group } = props;
  const [open, setOpen] = useState(false);
  const picked = group.options.filter((option) => group.values.includes(option.value));
  const Icon = group.icon;
  const named = picked.map((option) => option.label).join(", ");

  function toggle(value: string) {
    if (group.single) {
      props.onChange([value]);
      setOpen(false);
      return;
    }
    props.onChange(
      group.values.includes(value)
        ? group.values.filter((one) => one !== value)
        : [...group.values, value],
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={picked.length > 0 ? `${group.label}: ${named}` : group.label}
        render={<Button variant="outline" />}
      >
        {picked.length > 0 && Icon ? (
          <Icon data-icon="inline-start" />
        ) : (
          <CirclePlusIcon data-icon="inline-start" />
        )}
        {group.label}
        {picked.length > 0 && (
          <>
            <Separator orientation="vertical" />
            {picked.length > badgeLimit ? (
              <span className="animate-badge-in inline-flex">
                <Badge variant="secondary">
                  <RollingCount value={picked.length} /> seleccionados
                </Badge>
              </span>
            ) : (
              picked.map((option) => (
                <span key={option.value} className="animate-badge-in inline-flex">
                  <Badge variant="secondary">
                    <span className="max-w-40 truncate">{option.label}</span>
                  </Badge>
                </span>
              ))
            )}
          </>
        )}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72">
        <FilterOptionList group={group} onToggle={toggle} />
        {picked.length > 0 && !group.required && (
          <>
            <Separator />
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                props.onChange([]);
                setOpen(false);
              }}
            >
              Limpiar filtro
            </Button>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}

/** A number that rolls to its new value, keyed so each change replays the roll. */
function RollingCount(props: { value: number }) {
  return (
    <span className="inline-flex overflow-hidden tabular-nums">
      <span key={props.value} className="animate-count-roll">
        {props.value}
      </span>
    </span>
  );
}

/** Past this many values, a group's list gets a search box. */
const searchableOptionCount = 7;

function FilterOptionList(props: { group: FilterGroup; onToggle: (value: string) => void }) {
  const { group } = props;
  const [query, setQuery] = useState("");
  const hasSearch = group.options.length > searchableOptionCount;
  const options = matchingOptions(group.options, query);
  const searchLabel = `Buscar ${group.label.toLocaleLowerCase("es")}`;
  const list = useRef<HTMLDivElement>(null);

  // Up and down move between the values, as in a menu; Tab still leaves the list.
  function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const rows = [...(list.current?.querySelectorAll<HTMLElement>("[data-filter-row]") ?? [])];
    if (rows.length === 0) return;
    event.preventDefault();
    const at = rows.findIndex((row) => row === document.activeElement);
    const step = event.key === "ArrowDown" ? 1 : -1;
    const next = at === -1 ? (step === 1 ? 0 : rows.length - 1) : at + step;
    rows.at(next % rows.length)?.focus();
  }

  return (
    <div className="flex flex-col gap-1" onKeyDown={moveFocus}>
      {hasSearch && (
        <Input
          autoFocus
          aria-label={searchLabel}
          placeholder={searchLabel}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      )}
      <div ref={list} className="flex max-h-72 flex-col overflow-y-auto">
        {optionSections(options).map((section) => (
          <div key={section.name ?? ""} className="flex flex-col">
            {section.name && (
              <p className="text-muted-foreground px-2 py-1.5 text-xs">{section.name}</p>
            )}
            {section.options.map((option) => (
              <OptionRow
                key={option.value}
                option={option}
                checked={group.values.includes(option.value)}
                autoFocus={!hasSearch && option.value === options[0]?.value}
                onToggle={() => props.onToggle(option.value)}
              />
            ))}
          </div>
        ))}
        {options.length === 0 && (
          <p className="text-muted-foreground px-2 py-1.5 text-sm">Sin resultados.</p>
        )}
      </div>
    </div>
  );
}

/** A value's row: its box, its name and, on the right, how many records it matches. */
function OptionRow(props: {
  option: FilterOption;
  checked: boolean;
  autoFocus: boolean;
  onToggle: () => void;
}) {
  const { option } = props;
  return (
    <Button
      data-filter-row
      autoFocus={props.autoFocus}
      variant="ghost"
      size="sm"
      className="justify-start"
      title={option.label}
      aria-pressed={props.checked}
      onClick={props.onToggle}
    >
      <Checkbox checked={props.checked} tabIndex={-1} aria-hidden className="pointer-events-none" />
      <span className="min-w-0 flex-1 truncate text-left">{option.label}</span>
      {option.count !== undefined && (
        <span className="text-muted-foreground text-xs">
          <RollingCount value={option.count} />
        </span>
      )}
    </Button>
  );
}
