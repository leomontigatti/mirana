import { CalendarClockIcon, CalendarSyncIcon } from "lucide-react";
import { createFileRoute } from "@tanstack/react-router";
import { cn } from "cn";

import { Button } from "#/components/ui/button.tsx";
import { EmptyState } from "#/components/ui/empty-state.tsx";
import { formatDateTime, practiceTimeZone } from "#/lib/dates.ts";
import { loaded } from "#/lib/loaded.ts";
import { practitionerColorClasses } from "#/lib/practitioner-colors.ts";
import type { ToRescheduleEntry, ToRescheduleReason } from "#/organization/to-reschedule.ts";
import {
  AppointmentChangeDialog,
  useAppointmentChange,
} from "#/routes/_app/agenda/-appointment-change.tsx";
import type { AppointmentChange } from "#/routes/_app/agenda/-appointment-change.tsx";
import { getToReschedule } from "#/server/appointments.functions.ts";

// The "to reschedule" list (ui: "Turnos a reprogramar"): future appointments
// that time off, a closure or a schedule change left outside working time, of
// someone deactivated or in a deactivated place, soonest first, for reception
// to call each patient.
// Each one is rescheduled or cancelled in a dialog over the list; one of
// someone deactivated cannot take a new time until they are reactivated, and
// one in a deactivated place is told why free times may be missing.

export const Route = createFileRoute("/_app/a-reprogramar/")({
  head: () => ({ meta: [{ title: "A reprogramar · mirana" }] }),
  loader: () => getToReschedule(),
  component: ToRescheduleList,
});

const reasonLabels: Record<ToRescheduleReason, string> = {
  timeOff: "El profesional tiene una licencia",
  closure: "La sede está cerrada",
  outsideSchedules: "Fuera de los horarios del profesional",
  practitionerInactive: "El profesional está archivado",
  patientInactive: "El paciente está archivado",
  roomInactive: "El consultorio está archivado",
};

/** The reasons an appointment cannot take a new time yet. */
const blockedReasons: ToRescheduleReason[] = ["practitionerInactive", "patientInactive"];

/** What else an administrator can do for an appointment in a deactivated place. */
const placeRemedies: Partial<Record<ToRescheduleReason, string>> = {
  roomInactive: "restaurar el consultorio",
};

function ToRescheduleList() {
  const { appointments } = loaded(Route.useLoaderData());
  // One dialog for the whole list: it outlives the row it moves or cancels, the last one too.
  const change = useAppointmentChange();
  return (
    <>
      {appointments.length === 0 ? (
        <EmptyState
          icon={CalendarSyncIcon}
          title="Sin turnos a reprogramar"
          description="Ningún turno quedó fuera de horario ni con algo archivado."
        />
      ) : (
        <ul className="flex flex-col divide-y rounded-xl ring-1 ring-foreground/10">
          {appointments.map((entry) => (
            <EntryRow
              key={entry.id}
              entry={entry}
              onChange={(kind) => change.open({ change: kind, appointmentId: entry.id })}
            />
          ))}
        </ul>
      )}
      <AppointmentChangeDialog change={change} />
    </>
  );
}

/** Why the entry cannot move yet, or what else would bring free times back. */
function entryNote(reason: ToRescheduleReason): string | null {
  if (blockedReasons.includes(reason)) {
    return "No se puede reprogramar hasta que un administrador lo restaure.";
  }
  const placeRemedy = placeRemedies[reason];
  return placeRemedy
    ? `Solo hay horarios libres en consultorios activos. Si no aparece ninguno, un administrador puede ${placeRemedy} o cargarle otro horario al profesional.`
    : null;
}

function EntryRow(props: {
  entry: ToRescheduleEntry;
  onChange: (change: AppointmentChange) => void;
}) {
  const { entry, onChange } = props;
  const note = entryNote(entry.reason);
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 p-4">
      <div
        className={cn("h-10 w-1 shrink-0 rounded-full", practitionerColorClasses[entry.color])}
      />
      <div className="flex min-w-0 flex-1 basis-60 flex-col gap-0.5 text-sm">
        <p className="font-medium">
          {formatDateTime(entry.start, practiceTimeZone)} · {entry.patientName}
        </p>
        <p className="text-muted-foreground">
          {entry.practitioner.displayName} · {entry.medicalServiceName} · {entry.roomName}
        </p>
        <p>{reasonLabels[entry.reason]}</p>
        {note && <p className="text-muted-foreground">{note}</p>}
      </div>
      <div className="flex gap-2">
        <Button variant="destructive" onClick={() => onChange("cancel")}>
          Cancelar turno
        </Button>
        {!blockedReasons.includes(entry.reason) && (
          <Button variant="outline" onClick={() => onChange("reschedule")}>
            <CalendarClockIcon aria-hidden="true" /> Reprogramar
          </Button>
        )}
      </div>
    </li>
  );
}
