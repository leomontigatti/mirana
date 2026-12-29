import { ArchiveIcon, ArchiveRestoreIcon, PlusIcon } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { Badge } from "#/components/ui/badge.tsx";
import { Button } from "#/components/ui/button.tsx";
import { EmptyState } from "#/components/ui/empty-state.tsx";

// What a record that can be archived shows of it. `ending` is its noun's: `Archivada` or `Archivado`.

/** Beside its name, in a list and on its page. An active one says nothing. */
export const ArchivedBadge = (props: { active: boolean; ending: "a" | "o" }) =>
  !props.active && <Badge variant="info">{`Archivad${props.ending}`}</Badge>;

/** Its dialog's title: its name and its badge, or for a new one (`null`) what is created. */
export const RecordTitle = (props: {
  record: { name: string; active: boolean } | null;
  ending: "a" | "o";
  createLabel: string;
}) =>
  props.record ? (
    <span className="flex items-center gap-2">
      <span className="min-w-0 wrap-anywhere">{props.record.name}</span>
      <ArchivedBadge active={props.record.active} ending={props.ending} />
    </span>
  ) : (
    props.createLabel
  );

/** `Archivar` or `Restaurar`, at the start of its dialog's footer. */
export const ArchiveButton = (props: {
  active: boolean;
  pending: boolean;
  disabled: boolean;
  onChange: (active: boolean) => void;
}) => (
  <Button
    variant={props.active ? "destructive" : "outline"}
    pending={props.pending}
    disabled={props.disabled}
    onClick={() => props.onChange(!props.active)}
  >
    {props.active ? <ArchiveIcon aria-hidden="true" /> : <ArchiveRestoreIcon aria-hidden="true" />}
    {props.active ? "Archivar" : "Restaurar"}
  </Button>
);

/** A list with no record, or, with `showArchived`, none active. Only whoever may create one is told to. */
export function EmptyRecords(props: {
  icon: LucideIcon;
  /** The records, as `Sin …` names them. */
  none: string;
  ending: "a" | "o";
  createLabel: string;
  onCreate?: () => void;
  showArchived?: () => void;
}) {
  const { none, ending, onCreate, showArchived } = props;
  const article = ending === "a" ? "la" : "lo";
  const archived = `${onCreate ? `Empezá creando un${ending === "a" ? "a" : "o"}, o mirá` : "Mirá"} ${article}s archivad${ending}s.`;
  const first = `Empezá creando ${ending === "a" ? "la primera" : "el primero"}.`;
  return (
    <EmptyState
      icon={props.icon}
      title={showArchived ? `Sin ${none} activ${ending}s` : `Sin ${none}`}
      description={
        showArchived
          ? `No hay ${none} activ${ending}s. ${archived}`
          : `Todavía no hay ${none}.${onCreate ? ` ${first}` : ""}`
      }
    >
      {onCreate && (
        <Button onClick={onCreate}>
          <PlusIcon aria-hidden="true" /> {props.createLabel}
        </Button>
      )}
      {showArchived && (
        <Button variant={onCreate ? "outline" : "default"} onClick={showArchived}>
          {`Ver archivad${ending}s`}
        </Button>
      )}
    </EmptyState>
  );
}
