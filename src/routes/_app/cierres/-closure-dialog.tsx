import { RangeEntryDialog } from "#/components/range-entry-dialog.tsx";
import type { RangeEntrySubject } from "#/components/range-entry-dialog.tsx";
import { changedMeanwhile } from "#/lib/changed-meanwhile.ts";
import { commonRefusals } from "#/lib/refusal-text.ts";
import { rangeEntryLabel } from "#/lib/time-ranges.ts";
import type { ClosureInput } from "#/lib/time-ranges.ts";
import type { Closure } from "#/organization/closures.ts";
import {
  addClosure,
  editClosure,
  getClosures,
  removeClosure,
} from "#/server/closures.functions.ts";

const refusals = {
  ...commonRefusals,
  forbidden: { text: "Solo un administrador puede cambiar cierres." },
  notFound: { text: "Ya no encontramos este cierre." },
  changed: { text: "Alguien lo cambió mientras tanto. Cerrá y volvé a abrirlo." },
};

async function saveClosure(closure: Closure | null, data: ClosureInput) {
  if (!closure) {
    return addClosure({ data });
  }
  const now = await getClosures();
  if (!now.ok) {
    return now;
  }
  return (
    changedMeanwhile(closure, now.closures) ??
    editClosure({ data: { ...data, closureId: closure.id } })
  );
}

async function deleteClosure(closure: Closure) {
  const now = await getClosures();
  return now.ok
    ? (changedMeanwhile(closure, now.closures) ??
        removeClosure({ data: { closureId: closure.id } }))
    : now;
}

const subject: RangeEntrySubject<Closure, keyof typeof refusals> = {
  tag: "closure",
  noun: "closure",
  title: ({ entry }) => rangeEntryLabel(entry),
  createTitle: "Nuevo cierre",
  createLabel: "Crear cierre",
  refusals,
  save: (closure, { owner: _none, ...data }) => saveClosure(closure, data),
  removal: {
    question: "¿Eliminar este cierre?",
    lost: "El cierre se borra y no se puede recuperar.",
    call: deleteClosure,
  },
};

/** A closure, new (`null`) or as listed: when it is, and `Eliminar`. */
export const ClosureDialog = (props: {
  closure: Closure | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) => (
  <RangeEntryDialog
    subject={subject}
    record={props.closure}
    open={props.open}
    onOpenChange={props.onOpenChange}
  />
);
