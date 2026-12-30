import { RangeEntryDialog } from "#/components/range-entry-dialog.tsx";
import type { RangeEntrySubject } from "#/components/range-entry-dialog.tsx";
import { changedMeanwhile } from "#/lib/changed-meanwhile.ts";
import { commonRefusals } from "#/lib/refusal-text.ts";
import type { TimeOffInput } from "#/lib/time-ranges.ts";
import type { SchedulePractitioner } from "#/organization/practitioners.ts";
import type { TimeOff } from "#/organization/time-off.ts";
import { addTimeOff, editTimeOff, getTimeOff, removeTimeOff } from "#/server/time-off.functions.ts";

const refusals = {
  ...commonRefusals,
  forbidden: {
    text: "Solo un administrador o el propio profesional pueden cambiar sus licencias.",
  },
  notFound: { text: "Ya no encontramos esta licencia." },
  changed: { text: "Alguien la cambió mientras tanto. Cerrá y volvé a abrirla." },
};

async function saveTimeOff(timeOff: TimeOff | null, data: TimeOffInput) {
  if (!timeOff) {
    return addTimeOff({ data });
  }
  const now = await getTimeOff();
  if (!now.ok) {
    return now;
  }
  const { practitionerId: _same, ...changes } = data;
  return (
    changedMeanwhile(timeOff, now.timeOff) ??
    editTimeOff({ data: { ...changes, timeOffId: timeOff.id } })
  );
}

async function deleteTimeOff(timeOff: TimeOff) {
  const now = await getTimeOff();
  return now.ok
    ? (changedMeanwhile(timeOff, now.timeOff) ?? removeTimeOff({ data: { timeOffId: timeOff.id } }))
    : now;
}

const subject: RangeEntrySubject<TimeOff, keyof typeof refusals> = {
  tag: "time-off",
  noun: "timeOff",
  title: ({ practitionerName }) => `Licencia de ${practitionerName}`,
  createTitle: "Nueva licencia",
  createLabel: "Crear licencia",
  refusals,
  save: (timeOff, { owner, ...data }) =>
    saveTimeOff(timeOff, { ...data, practitionerId: timeOff?.practitionerId ?? owner }),
  removal: {
    question: "¿Eliminar esta licencia?",
    lost: "La licencia se borra y no se puede recuperar.",
    call: deleteTimeOff,
  },
};

/** A time off, new (`null`) or as listed: when it is, whose for a new one, and `Eliminar`. */
export const TimeOffDialog = (props: {
  timeOff: TimeOff | null;
  /** Those the viewer may record it for: a practitioner, only themself. */
  practitioners: readonly SchedulePractitioner[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) => (
  <RangeEntryDialog
    subject={subject}
    record={props.timeOff}
    owners={props.practitioners.map(({ id, displayName }) => ({ value: id, label: displayName }))}
    open={props.open}
    onOpenChange={props.onOpenChange}
  />
);
