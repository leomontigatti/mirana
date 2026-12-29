import { LoaderCircleIcon, SearchIcon, XIcon } from "lucide-react";
import { useRef } from "react";
import type { ComponentProps } from "react";

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "#/components/ui/input-group.tsx";

export interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  /** What it searches, such as `Buscar cliente`, for a screen reader. */
  label: string;
  /** What it searches by, such as `Buscar por nombre o teléfono`. */
  placeholder: string;
  /** While a server searches, a spinner takes the magnifier's place. */
  isSearching?: boolean;
  autoFocus?: boolean;
  onKeyDown?: ComponentProps<typeof InputGroupInput>["onKeyDown"];
  className?: string;
}

/** A search box, with a button that clears it while it has text. */
export function SearchInput(props: SearchInputProps) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <InputGroup className={props.className}>
      <InputGroupAddon>
        {props.isSearching ? (
          <LoaderCircleIcon role="img" aria-label="Buscando" className="animate-spin" />
        ) : (
          <SearchIcon aria-hidden="true" />
        )}
      </InputGroupAddon>
      <InputGroupInput
        ref={input}
        aria-label={props.label}
        placeholder={props.placeholder}
        autoFocus={props.autoFocus}
        onKeyDown={props.onKeyDown}
        value={props.value}
        onValueChange={props.onChange}
      />
      {props.value !== "" && (
        <InputGroupAddon align="inline-end">
          <InputGroupButton
            size="icon-xs"
            aria-label="Borrar búsqueda"
            onClick={() => {
              props.onChange("");
              // The button leaves with the text.
              input.current?.focus();
            }}
          >
            <XIcon aria-hidden="true" />
          </InputGroupButton>
        </InputGroupAddon>
      )}
    </InputGroup>
  );
}
