import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { SearchIcon } from "lucide-react";
import { cn } from "cn";
import { useState } from "react";

import { comboboxTextChange } from "#/components/combobox-text.ts";
import { placeAttributes } from "#/components/field-size.ts";
import type { FieldPlace } from "#/components/field-size.ts";
import { FieldProblemText, useFieldId, useFieldProblem } from "#/components/field-problem.tsx";
import {
  FormFieldLabel,
  joinIds,
  pickedIn,
  useFieldContext,
  useSubmitting,
} from "#/components/form-fields.tsx";
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor,
} from "#/components/ui/combobox.tsx";
import { Field } from "#/components/ui/field.tsx";
import { InputGroupAddon } from "#/components/ui/input-group.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";

// The form kit's comboboxes, registered in `app-form.tsx`: one pick, from a
// server search or a list the page holds, and several picked from a list the page holds.

/** What a `ComboboxField` finds for the text in its box. */
export interface ComboboxSearch<Item> {
  /** The answer to the text in the box; none until there is one. */
  items: Item[] | undefined;
  /** Whether that answer is still on its way. */
  waiting: boolean;
  /** Why the search failed, shown under the box. */
  problem: string | null;
  /** A muted line under the list, such as that more records match. */
  note?: string | null;
}

/** An option of a `ComboboxField` over a list the page holds: its value, name, and a line that tells it apart. */
interface ComboboxOption {
  value: string;
  label: string;
  detail?: string | null;
}

interface ComboboxCommon extends FieldPlace {
  label: string;
  /** Marks the label `Opcional`. */
  optional?: boolean;
  placeholder: string;
  /** The clear button's accessible name. */
  clearLabel: string;
  /** The line the list shows when nothing matches. */
  emptyText: string;
  /**
   * A link at the list's bottom that creates the record searched for: after
   * `emptyText` when nothing matches, after `prompt` otherwise.
   */
  create?: { label: string; prompt: string; onCreate: () => void };
}

/** One record, found by a server search, held whole in the field. */
interface ComboboxSearchProps<Item> extends ComboboxCommon {
  /** Searches the server for what is typed, as style-guide § Tables says. */
  useSearch: (query: string) => ComboboxSearch<Item>;
  itemLabel: (item: Item) => string;
  itemKey: (item: Item) => string;
  /** A muted line under an item's name that tells it apart. */
  itemDetail?: (item: Item) => string | null;
}

/** One option of a list the page holds, its value held in the field. */
interface ComboboxOptionsProps extends ComboboxCommon {
  options: ComboboxOption[];
}

type ComboboxFieldProps<Item> = ComboboxSearchProps<Item> | ComboboxOptionsProps;

/**
 * One pick from a list that typing narrows: a server search's records, or a
 * list the page holds. What was picked stays in the box; the list opens on
 * the answer to the text in the box, or on a click for a held list.
 */
export function ComboboxField<Item>(props: ComboboxFieldProps<Item>) {
  return "options" in props ? <OptionsCombobox {...props} /> : <SearchCombobox {...props} />;
}

function SearchCombobox<Item>(props: ComboboxSearchProps<Item>) {
  const field = useFieldContext<Item | null>();
  const value = field.state.value;
  const box = useComboboxText(value === null ? null : props.itemLabel(value), value !== null, () =>
    field.handleChange(null),
  );
  const search = props.useSearch(box.query);
  return (
    <ComboboxBox
      {...props}
      search={search}
      box={box}
      value={value}
      onPick={(item) => field.handleChange(item)}
      onBlur={field.handleBlur}
      name={field.name}
    />
  );
}

const folded = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

function OptionsCombobox(props: ComboboxOptionsProps) {
  const field = useFieldContext<string>();
  const picked = props.options.find((option) => option.value === field.state.value) ?? null;
  const box = useComboboxText(picked?.label ?? null, picked !== null, () => field.handleChange(""));
  const query = folded(box.query.trim());
  const items = props.options.filter((option) =>
    folded(`${option.label} ${option.detail ?? ""}`).includes(query),
  );
  return (
    <ComboboxBox
      {...props}
      search={{ items, waiting: false, problem: null }}
      box={box}
      value={picked}
      onPick={(option) => field.handleChange(option?.value ?? "")}
      onBlur={field.handleBlur}
      name={field.name}
      itemLabel={(option) => option.label}
      itemKey={(option) => option.value}
      itemDetail={(option) => option.detail ?? null}
      openOnClick
    />
  );
}

/** The box both kinds share: the label, the input, the list, and their problems. */
function ComboboxBox<Item>(
  props: Omit<ComboboxSearchProps<Item>, "useSearch"> & {
    search: ComboboxSearch<Item>;
    box: ReturnType<typeof useComboboxText>;
    value: Item | null;
    onPick: (item: Item | null) => void;
    onBlur: () => void;
    name: string;
    openOnClick?: boolean;
  },
) {
  const { search, box, value } = props;
  const [open, setOpen] = useState(false);
  const { problem, errorId, searchErrorId, marked } = useComboboxProblem(props.name, search);
  const id = useFieldId(props.name);
  // The list takes the box's whole width, not the bare input's.
  const anchor = useComboboxAnchor();

  return (
    <Field {...placeAttributes(props, "full")} data-invalid={marked}>
      <FormFieldLabel htmlFor={id} optional={props.optional}>
        {props.label}
      </FormFieldLabel>
      <Combobox
        items={search.items ?? []}
        filter={null}
        value={value}
        onValueChange={(item) => props.onPick(item)}
        inputValue={box.text}
        onInputValueChange={box.change}
        open={open && search.items !== undefined}
        onOpenChange={setOpen}
        openOnInputClick={props.openOnClick}
        itemToStringLabel={props.itemLabel}
        isItemEqualToValue={(item, other) => props.itemKey(item) === props.itemKey(other)}
      >
        <div ref={anchor}>
          <ComboboxInput
            id={id}
            className="w-full"
            placeholder={props.placeholder}
            showTrigger={false}
            showClear={value !== null}
            clearLabel={props.clearLabel}
            onBlur={props.onBlur}
            aria-invalid={marked}
            aria-describedby={joinIds(errorId, searchErrorId)}
          >
            <SearchMark waiting={search.waiting} />
          </ComboboxInput>
        </div>
        <ComboboxContent anchor={anchor} className="flex flex-col">
          <ComboboxResults {...props} note={search.note} empty={search.items?.length === 0} />
        </ComboboxContent>
      </Combobox>
      <FieldProblemText id={errorId}>{problem}</FieldProblemText>
      <FieldProblemText id={searchErrorId}>{search.problem}</FieldProblemText>
    </Field>
  );
}

/** The field's own problem and a failed search, which marks the field like one. */
function useComboboxProblem(name: string, search: ComboboxSearch<unknown>) {
  const { problem, errorId, invalid } = useFieldProblem(name);
  const id = useFieldId(name);
  const searchErrorId = search.problem ? `${id}-search-error` : undefined;
  return { problem, errorId, searchErrorId, marked: invalid ?? (searchErrorId ? true : undefined) };
}

/** A spinner in the box while the answer is on its way. */
function SearchMark(props: { waiting: boolean }) {
  return (
    <InputGroupAddon>
      {props.waiting ? <Spinner aria-label="Buscando" /> : <SearchIcon aria-hidden="true" />}
    </InputGroupAddon>
  );
}

function ComboboxResults<Item>(
  props: Omit<ComboboxSearchProps<Item>, "useSearch"> & {
    note?: string | null;
    /** Whether the search found nothing. */
    empty: boolean;
  },
) {
  const { create } = props;
  return (
    <>
      {!create && <ComboboxEmpty>{props.emptyText}</ComboboxEmpty>}
      <ComboboxList className="min-h-0">
        {(item: Item) => (
          <ComboboxItem key={props.itemKey(item)} value={item}>
            <span className="flex flex-col">
              {props.itemLabel(item)}
              {props.itemDetail?.(item) && (
                <span className="text-muted-foreground text-xs">{props.itemDetail(item)}</span>
              )}
            </span>
          </ComboboxItem>
        )}
      </ComboboxList>
      {props.note && (
        <p className="text-muted-foreground shrink-0 border-t px-3 py-2 text-sm">{props.note}</p>
      )}
      {create && <CreateLine create={create} emptyText={props.empty ? props.emptyText : null} />}
    </>
  );
}

/** Always at the bottom, after `emptyText` when nothing matches: the list may not show the one searched for. */
function CreateLine(props: {
  create: NonNullable<ComboboxCommon["create"]>;
  emptyText: string | null;
}) {
  const { create, emptyText } = props;
  return (
    <div
      className={cn(
        "text-muted-foreground flex shrink-0 flex-wrap items-center justify-center gap-x-1 px-3 py-2 text-sm",
        emptyText === null && "border-t",
      )}
    >
      {emptyText ?? create.prompt}
      {/* Opens a dialog, so a button, styled as the links in a sentence are
          (the assistant status's `Ver …` links). */}
      <ButtonPrimitive
        onClick={create.onCreate}
        className="hover:text-primary underline underline-offset-4"
      >
        {create.label}
      </ButtonPrimitive>
    </div>
  );
}

/** An option of a `MultiComboboxField`: its name, and a line that tells it apart. */
interface DetailedOption {
  value: string;
  label: string;
  detail: string;
}

/**
 * Several records picked from a list the page already holds: each pick shows
 * as a chip in the box, and typing narrows the list by name.
 */
export function MultiComboboxField(
  props: FieldPlace & {
    label: string;
    /** Marks the label `Opcional`. */
    optional?: boolean;
    options: DetailedOption[];
    placeholder?: string;
    /** The line the list shows when there is nothing to pick. */
    emptyText: string;
    /** The line the list shows when the search finds nothing. */
    noMatchText: (query: string) => string;
    /** A chip's remove button's accessible name. */
    removeLabel: (label: string) => string;
  },
) {
  const field = useFieldContext<string[]>();
  const submitting = useSubmitting(field.form);
  const { problem, errorId, invalid } = useFieldProblem(field.name);
  const id = useFieldId(field.name);
  const [query, setQuery] = useState("");
  // The list takes the box's whole width, not the bare input's.
  const anchor = useComboboxAnchor();
  const picked = props.options.filter((option) => field.state.value.includes(option.value));

  return (
    <Field {...placeAttributes(props, "full")} data-invalid={invalid}>
      <FormFieldLabel htmlFor={id} optional={props.optional}>
        {props.label}
      </FormFieldLabel>
      <Combobox
        multiple
        items={props.options}
        value={picked}
        onValueChange={(options: DetailedOption[], details) => {
          // Base UI drops every pick on an Escape with the list closed: a
          // second Escape to close it would lose them. A chip removes its own.
          if (details.reason === "escape-key") {
            return;
          }
          field.handleChange(
            pickedIn(
              props.options,
              options.map((option) => option.value),
            ),
          );
        }}
        inputValue={query}
        onInputValueChange={setQuery}
        itemToStringLabel={(option: DetailedOption) => option.label}
        isItemEqualToValue={(option, other) => option.value === other.value}
        disabled={submitting}
      >
        <ComboboxChips ref={anchor}>
          <ComboboxValue>
            {(options: DetailedOption[]) =>
              options.map((option) => (
                <ComboboxChip key={option.value} removeLabel={props.removeLabel(option.label)}>
                  {option.label}
                </ComboboxChip>
              ))
            }
          </ComboboxValue>
          <ComboboxChipsInput
            id={id}
            placeholder={props.placeholder}
            onBlur={field.handleBlur}
            aria-invalid={invalid}
            aria-describedby={errorId}
          />
        </ComboboxChips>
        <ComboboxContent anchor={anchor}>
          <ComboboxEmpty>
            {props.options.length === 0 ? props.emptyText : props.noMatchText(query.trim())}
          </ComboboxEmpty>
          <ComboboxList>
            {(option: DetailedOption) => (
              <ComboboxItem key={option.value} value={option}>
                <span className="flex flex-col">
                  {option.label}
                  <span className="text-muted-foreground text-xs">{option.detail}</span>
                </span>
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
      <FieldProblemText id={errorId}>{problem}</FieldProblemText>
    </Field>
  );
}

/** The box's text and what it searches for, as `comboboxTextChange` moves them. */
function useComboboxText(pickedLabel: string | null, picked: boolean, dropPick: () => void) {
  const [text, setText] = useState(pickedLabel ?? "");
  const [query, setQuery] = useState("");
  function change(next: string, { reason }: { reason: string }) {
    const moved = comboboxTextChange(next, reason, picked);
    if (!moved) {
      return;
    }
    setText(moved.text);
    setQuery(moved.query);
    if (moved.dropPick) {
      dropPick();
    }
  }
  return { text, query, change };
}
