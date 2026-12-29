import {
  Combobox as ComboboxPrimitive,
  ComboboxChip,
  ComboboxChipRemove,
  ComboboxChips,
  ComboboxClear,
  ComboboxContent,
  ComboboxInput,
  ComboboxItem,
  ComboboxItemIndicator,
  ComboboxList,
  ComboboxValue,
} from "@ui-sdk/react/combobox";
import type { ListAnnouncement } from "@ui-sdk/react/combobox";
import { cn } from "cn";
import { CheckIcon, LoaderCircleIcon, SearchIcon, XIcon } from "lucide-react";
import { useState } from "react";

import { matchesOption } from "#/components/ui/combobox-text.ts";
import { useFieldRequired } from "#/components/ui/field-required.ts";
import { IconTooltip } from "#/components/ui/icon-tooltip.tsx";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  inputGroupControlClassName,
} from "#/components/ui/input-group.tsx";
import { Input, inputClassName } from "#/components/ui/input.tsx";
import { optionClassName, optionTickClassName, popupClassName } from "#/components/ui/popup.ts";

// Look: shadcn/ui's combobox (MIT, LICENSE-shadcn-ui.txt), as two components that take their options
// as data: one pick, and several as chips. The create line is an option of the list, not a button
// under it, so the arrows and Enter reach it with the focus still in the box.

export interface ComboboxOption {
  value: string;
  label: string;
  /** A muted line under the label that tells it apart, and is searched too. */
  detail?: string | null;
}

interface ComboboxCommon {
  /** Undefined until they are read. */
  options: readonly ComboboxOption[] | undefined;
  placeholder?: string;
  /** The line the list says when none matches. */
  emptyText: string;
  required?: boolean;
  disabled?: boolean;
  id?: string;
  autoFocus?: boolean;
  onBlur?: () => void;
  /** Only outside a `Field`, whose label names it. */
  "aria-label"?: string;
}

export interface ComboboxProps extends ComboboxCommon {
  value: string | null;
  onValueChange: (value: string | null) => void;
  /** The picked record's name, for one that `options` may not hold, as in a server search. */
  valueLabel?: string;
  /** The options are a server's answer to what is typed: the list shows them all. */
  onSearch?: (query: string) => void;
  /** Why the options could not be read, said in the list. */
  failure?: string | null;
  /** A muted line under the list, such as that more records match. */
  note?: string | null;
  /** Starts a new record with the text typed, from the list's last line, there whatever matches. */
  onCreate?: (typed: string) => void;
  /** That line's own words, `Crear uno nuevo` unless it says: `Crear una nueva`. */
  createLabel?: string;
  readOnly?: boolean;
}

// No record has it: UI SDK draws and reports the line as one more option.
const createValue = "\0new-record";

const popupClass = cn(
  popupClassName,
  "flex w-(--anchor-width) flex-col overflow-hidden [--list-height:var(--available-height)]",
);
const listClass =
  "max-h-[min(--spacing(72),calc(var(--list-height)---spacing(12)))] min-h-0 overflow-y-auto overscroll-contain p-1 empty:p-0";

const filterOption = (
  { label, keywords = [] }: { label: string; keywords?: readonly string[] },
  query: string,
) => matchesOption([label, ...keywords], query);

const isMatch = ({ label, detail }: ComboboxOption, query: string) =>
  matchesOption(detail ? [label, detail] : [label], query);

function OptionItem({ value, label, detail }: ComboboxOption) {
  return (
    <ComboboxItem
      value={value}
      label={label}
      keywords={detail ? [detail] : []}
      className={optionClassName}
    >
      <span className="flex min-w-0 flex-col">
        <span className="wrap-anywhere">{label}</span>
        {detail && <span className="text-xs wrap-anywhere text-muted-foreground">{detail}</span>}
      </span>
      <ComboboxItemIndicator className={optionTickClassName}>
        <CheckIcon aria-hidden="true" />
      </ComboboxItemIndicator>
    </ComboboxItem>
  );
}

const Line = (props: { children: string }) => (
  <p className="shrink-0 px-3 py-2 text-center text-sm text-muted-foreground">{props.children}</p>
);

/** What a screen reader hears as the list narrows, or a chip goes. */
const announce =
  (says: { line: string | null; extra: number }) =>
  (change: ListAnnouncement): string => {
    if (change.type === "removed") {
      return `Se quitó ${change.label}`;
    }
    const count = change.count - says.extra;
    return says.line ?? (count === 1 ? "1 resultado" : `${count} resultados`);
  };

/** One record among many, found by typing. What was picked stays in the box. */
export function Combobox(props: ComboboxProps) {
  const { options, value, onSearch, onCreate, failure, readOnly = false } = props;
  const fieldRequired = useFieldRequired();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  // What is being typed. With nothing typed the box shows the name of `value`, whatever was pressed:
  // a pick the form did not take, or a record renamed meanwhile, never leaves another name in it.
  const [draft, setDraft] = useState<string | null>(null);
  const typed = draft ?? "";
  // A search's next answers may leave out the record the form holds, so its last name is kept. A pick
  // is kept apart, because the form may not take it.
  const [held, setHeld] = useState<ComboboxOption | null>(null);
  const [lastPick, setLastPick] = useState<ComboboxOption | null>(null);
  const named = [...(options ?? []), held, lastPick].find((one) => one?.value === value);
  if (named && (named.value !== held?.value || named.label !== held.label)) {
    setHeld(named);
  }

  const pickedLabel = named?.label ?? props.valueLabel ?? "";
  if (readOnly) {
    return <Input id={props.id} aria-label={props["aria-label"]} value={pickedLabel} readOnly />;
  }

  const isWaiting = options === undefined && !failure;
  let line = isWaiting ? "Buscando…" : (failure ?? null);
  if (options && !failure && !options.some((option) => onSearch || isMatch(option, typed))) {
    line = props.emptyText;
  }

  return (
    <ComboboxPrimitive<string>
      value={value}
      onValueChange={(next, details) => {
        if (next === createValue) {
          details.cancel();
          setOpen(false);
          onCreate?.(typed.trim());
        } else {
          // UI SDK reports no new query when the text typed is already the option's name.
          setDraft(null);
          setLastPick(options?.find((option) => option.value === next) ?? null);
          props.onValueChange(next);
        }
      }}
      query={draft ?? pickedLabel}
      onQueryChange={(query, { reason }) => {
        const isTyping = reason === "input-change";
        setDraft(isTyping ? query : null);
        if (isTyping) {
          onSearch?.(query);
        }
      }}
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        // The held name typed out in full is nothing typed, and UI SDK reports no query to undo it.
        if (!next && draft === pickedLabel) {
          setDraft(null);
        }
      }}
      itemToLabel={(one) => (one === value ? pickedLabel : "")}
      filter={(option, query) =>
        option.value === createValue || onSearch !== undefined || filterOption(option, query)
      }
      announcement={announce({ line, extra: onCreate ? 1 : 0 })}
      required={props.required ?? fieldRequired}
      disabled={props.disabled}
    >
      <InputGroup ref={setAnchor}>
        <InputGroupAddon>
          {isWaiting && open ? (
            <LoaderCircleIcon
              aria-hidden="true"
              className="animate-spin motion-reduce:animate-none"
            />
          ) : (
            <SearchIcon aria-hidden="true" />
          )}
        </InputGroupAddon>
        <ComboboxInput
          id={props.id}
          aria-label={props["aria-label"]}
          autoFocus={props.autoFocus}
          placeholder={props.placeholder}
          onBlur={props.onBlur}
          className={cn(inputClassName, inputGroupControlClassName)}
        />
        {value !== null && (
          <InputGroupAddon align="inline-end">
            <IconTooltip
              label="Quitar lo elegido"
              render={
                <ComboboxClear
                  aria-label="Quitar lo elegido"
                  render={<InputGroupButton size="icon-xs" />}
                />
              }
            >
              <XIcon aria-hidden="true" />
            </IconTooltip>
          </InputGroupAddon>
        )}
      </InputGroup>
      <ComboboxContent anchor={anchor} align="start" sideOffset={4} className={popupClass}>
        {line !== null && <Line>{line}</Line>}
        <ComboboxList className={cn(listClass, onCreate && "pb-0")}>
          {!failure && options?.map((option) => <OptionItem key={option.value} {...option} />)}
          {onCreate && (
            <ComboboxItem
              value={createValue}
              label={props.createLabel ?? "Crear uno nuevo"}
              className="group/create sticky bottom-0 -mx-1 flex flex-wrap justify-center gap-x-1 border-t bg-popover px-3 py-2 text-sm text-muted-foreground outline-none select-none data-highlighted:bg-accent"
            >
              ¿No está en la lista?
              <span className="text-foreground underline underline-offset-4">
                {props.createLabel ?? "Crear uno nuevo"}
              </span>
            </ComboboxItem>
          )}
        </ComboboxList>
        {props.note && (
          <p className="shrink-0 border-t px-3 py-2 text-sm text-muted-foreground">{props.note}</p>
        )}
      </ComboboxContent>
    </ComboboxPrimitive>
  );
}

export interface MultiComboboxProps extends ComboboxCommon {
  value: readonly string[];
  onValueChange: (value: string[]) => void;
}

/** Several records picked from a list the page holds, each a chip in the box. */
export function MultiCombobox(props: MultiComboboxProps) {
  const { options = [], value } = props;
  const fieldRequired = useFieldRequired();
  const [typed, setTyped] = useState("");
  const labelOf = (one: string) =>
    options.find((option) => option.value === one)?.label ?? "Ya no está en la lista";
  let line = props.options === undefined ? "Buscando…" : null;
  if (props.options && !options.some((option) => isMatch(option, typed))) {
    line = props.emptyText;
  }
  return (
    <ComboboxPrimitive<string, true>
      multiple
      value={[...value]}
      onValueChange={(next) => {
        // In the options' order, so the same picks are always the same value, after any that is no
        // longer an option: only its own button removes it.
        const known = options.map((option) => option.value);
        props.onValueChange([
          ...next.filter((one) => !known.includes(one)),
          ...known.filter((one) => next.includes(one)),
        ]);
      }}
      onQueryChange={(query, { reason }) => setTyped(reason === "input-change" ? query : "")}
      itemToLabel={labelOf}
      filter={filterOption}
      announcement={announce({ line, extra: 0 })}
      required={props.required ?? fieldRequired}
      disabled={props.disabled}
    >
      <ComboboxChips className="flex min-h-8 w-full flex-wrap items-center gap-1 rounded-lg border border-input px-1 py-1 transition-colors duration-150 has-[input:disabled]:bg-input/50 has-[input:disabled]:opacity-50 has-[input:focus-visible]:border-ring has-[input:focus-visible]:ring-3 has-[input:focus-visible]:ring-ring/50 has-[input[aria-invalid=true]]:border-destructive has-[input[aria-invalid=true]]:not-has-[input:focus-visible]:ring-3 has-[input[aria-invalid=true]]:not-has-[input:focus-visible]:ring-destructive/20 dark:bg-input/30">
        <ComboboxValue>
          {value.map((one) => (
            <ComboboxChip
              key={one}
              value={one}
              className="flex h-5.5 max-w-full items-center gap-0.5 rounded-sm bg-muted pl-1.5 text-xs font-medium"
            >
              <span className="truncate">{labelOf(one)}</span>
              <IconTooltip
                label={`Quitar ${labelOf(one)}`}
                render={
                  <ComboboxChipRemove
                    aria-label={`Quitar ${labelOf(one)}`}
                    className="relative flex size-5 items-center justify-center rounded-sm opacity-60 outline-none after:absolute after:-inset-0.5 hover:opacity-100 focus-visible:ring-3 focus-visible:ring-ring/50"
                  />
                }
              >
                <XIcon aria-hidden="true" className="size-3" />
              </IconTooltip>
            </ComboboxChip>
          ))}
        </ComboboxValue>
        <ComboboxInput
          id={props.id}
          aria-label={props["aria-label"]}
          autoFocus={props.autoFocus}
          placeholder={value.length === 0 ? props.placeholder : undefined}
          onBlur={props.onBlur}
          className="h-5.5 min-w-16 flex-1 bg-transparent px-1.5 text-base outline-none placeholder:text-muted-foreground md:text-sm"
        />
      </ComboboxChips>
      <ComboboxContent align="start" sideOffset={4} className={popupClass}>
        {line !== null && <Line>{line}</Line>}
        <ComboboxList className={listClass}>
          {options.map((option) => (
            <OptionItem key={option.value} {...option} />
          ))}
        </ComboboxList>
      </ComboboxContent>
    </ComboboxPrimitive>
  );
}
