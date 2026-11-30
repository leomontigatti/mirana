import { CheckIcon, CirclePlusIcon } from "lucide-react";
import { useState } from "react";

import { matchingOptions } from "#/components/filter-groups.ts";
import type { FilterGroup } from "#/components/filter-groups.ts";
import { Badge } from "#/components/ui/badge.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Popover, PopoverContent, PopoverTrigger } from "#/components/ui/popover.tsx";
import { Separator } from "#/components/ui/separator.tsx";

/** One button per filter, its value as a badge once applied. */
export function FilterBar(props: {
  groups: FilterGroup[];
  onPick: (groupId: string, value: string) => void;
  onRemove: (groupId: string) => void;
}) {
  return props.groups
    .filter((group) => group.options.length > 0)
    .map((group) => (
      <FilterButton
        key={group.id}
        group={group}
        onPick={(value) => props.onPick(group.id, value)}
        onRemove={() => props.onRemove(group.id)}
      />
    ));
}

function FilterButton(props: {
  group: FilterGroup;
  onPick: (value: string) => void;
  onRemove: () => void;
}) {
  const { group } = props;
  const [open, setOpen] = useState(false);
  const selected = group.options.find((option) => option.value === group.value);
  const Icon = group.icon;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={selected ? `${group.label}: ${selected.label}` : group.label}
        render={<Button variant="outline" />}
      >
        {selected && Icon ? (
          <Icon data-icon="inline-start" />
        ) : (
          <CirclePlusIcon data-icon="inline-start" />
        )}
        {group.label}
        {selected && (
          <>
            <Separator orientation="vertical" />
            <Badge variant="secondary">{selected.label}</Badge>
          </>
        )}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-56">
        <FilterOptionList
          group={group}
          onPick={(value) => {
            props.onPick(value);
            setOpen(false);
          }}
        />
        {selected && !group.required && (
          <>
            <Separator />
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                props.onRemove();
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

/** Past this many values, a group's list gets a search box. */
const searchableOptionCount = 7;

function FilterOptionList(props: { group: FilterGroup; onPick: (value: string) => void }) {
  const { group } = props;
  const [query, setQuery] = useState("");
  const hasSearch = group.options.length > searchableOptionCount;
  const options = matchingOptions(group.options, query);
  const searchLabel = `Buscar ${group.label.toLocaleLowerCase("es")}`;

  return (
    <>
      {hasSearch && (
        <Input
          autoFocus
          aria-label={searchLabel}
          placeholder={searchLabel}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      )}
      <div className="flex max-h-72 flex-col overflow-y-auto">
        {options.map((option, index) => (
          <Button
            key={option.value}
            autoFocus={!hasSearch && index === 0}
            variant="ghost"
            size="sm"
            className="justify-between"
            aria-pressed={option.value === group.value}
            onClick={() => props.onPick(option.value)}
          >
            {option.label}
            {option.value === group.value && <CheckIcon data-icon="inline-end" />}
          </Button>
        ))}
        {options.length === 0 && (
          <p className="text-muted-foreground px-2 py-1.5 text-sm">Sin resultados.</p>
        )}
      </div>
    </>
  );
}
