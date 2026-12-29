import { Listbox, ListboxItem, ListboxItemIndicator } from "@ui-sdk/react/listbox";
import { CheckIcon, CirclePlusIcon } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useRef, useState } from "react";

import { Badge } from "#/components/ui/badge.tsx";
import { Button } from "#/components/ui/button.tsx";
import { matchesOption } from "#/components/ui/combobox-text.ts";
import { Popover, PopoverContent, PopoverTrigger } from "#/components/ui/popover.tsx";
import { optionClassName, optionTickClassName } from "#/components/ui/popup.ts";
import { SearchInput } from "#/components/ui/search-input.tsx";

export interface FilterOption {
  value: string;
  label: string;
}

export interface FilterButtonProps {
  label: string;
  /** Its concept's icon, which takes the plus's place once it is applied. */
  icon: LucideIcon;
  options: readonly FilterOption[];
  /** `null` while it is off. */
  value: string | null;
  onPick: (value: string | null) => void;
  /** It always holds a value, so nothing clears it. */
  required?: boolean;
}

/** Past this many values, the list has a search box. */
const searchedPast = 7;

/** One filter of a list: a button with its name and, once applied, its value. */
export function FilterButton(props: FilterButtonProps) {
  const { label, icon: Icon } = props;
  const [open, setOpen] = useState(false);
  const picked = props.options.find(({ value }) => value === props.value);
  const pick = (value: string | null) => {
    props.onPick(value);
    setOpen(false);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={`Filtrar por ${label}${picked ? `: ${picked.label}` : ""}`}
        render={<Button variant="outline" />}
      >
        {picked ? <Icon aria-hidden="true" /> : <CirclePlusIcon aria-hidden="true" />}
        {label}
        {picked && (
          <>
            <span aria-hidden="true" className="h-4 w-px bg-border" />
            <Badge variant="secondary">
              <span className="max-w-40 truncate">{picked.label}</span>
            </Badge>
          </>
        )}
      </PopoverTrigger>
      <PopoverContent aria-label={label} className="w-60 gap-1 p-1">
        <Options {...props} picked={picked ?? null} onPick={pick} onKeep={() => setOpen(false)} />
        {picked && !props.required && (
          <div className="-mx-1 border-t px-1 pt-1">
            <Button
              variant="ghost"
              size="sm"
              className="w-full justify-start px-1.5"
              onClick={() => pick(null)}
            >
              Limpiar filtro
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

function Options(
  props: Pick<FilterButtonProps, "label" | "options"> & {
    picked: FilterOption | null;
    onPick: (value: string) => void;
    onKeep: () => void;
  },
) {
  const { picked } = props;
  const [query, setQuery] = useState("");
  const list = useRef<HTMLDivElement>(null);
  /** The chosen one again, which the list reports as `null`, is kept. */
  const pick = (value: string | null) =>
    value === null || value === picked?.value ? props.onKeep() : props.onPick(value);
  const hasSearch = props.options.length > searchedPast;
  const search = `Buscar ${props.label.toLocaleLowerCase("es")}`;
  const found = props.options.filter(({ label }) => matchesOption([label], query));
  return (
    <>
      {hasSearch && (
        <SearchInput
          autoFocus
          label={search}
          placeholder={search}
          value={query}
          onChange={setQuery}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              list.current?.querySelector<HTMLElement>("[role=option]")?.focus();
            }
            if (event.key === "Enter" && query !== "" && found[0]) {
              event.preventDefault();
              pick(found[0].value);
            }
          }}
        />
      )}
      {found.length === 0 ? (
        <p role="status" className="px-1.5 py-1 text-sm text-muted-foreground">
          Sin resultados.
        </p>
      ) : (
        <Listbox<string>
          ref={list}
          aria-label={props.label}
          activation="manual"
          deselectable
          value={picked?.value ?? null}
          onValueChange={pick}
          className="max-h-72 overflow-y-auto overscroll-contain"
        >
          {found.map(({ value, label }) => (
            <ListboxItem key={value} value={value} label={label} className={optionClassName}>
              <span className="truncate">{label}</span>
              <ListboxItemIndicator className={optionTickClassName}>
                <CheckIcon aria-hidden="true" />
              </ListboxItemIndicator>
            </ListboxItem>
          ))}
        </Listbox>
      )}
    </>
  );
}
