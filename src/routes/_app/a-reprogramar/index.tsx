import { CalendarSyncIcon } from "lucide-react";
import { createFileRoute } from "@tanstack/react-router";
import { cn } from "cn";

import { EmptyState } from "#/components/empty-state.tsx";
import { RefusalMessage } from "#/components/admin-form.tsx";
import { Button } from "#/components/shadcn/button.tsx";
import { useFormDialog } from "#/components/form-dialog.tsx";
import { useRefresh } from "#/hooks/use-refresh.ts";
import { CancelDialog } from "#/routes/_app/agenda/-cancel.tsx";
import { RescheduleDialog } from "#/routes/_app/agenda/-reschedule.tsx";
import { practitionerColorClasses } from "#/lib/practitioner-colors.ts";
import { getToReschedule } from "#/server/appointments.functions.ts";
import type { ToRescheduleEntry, ToRescheduleReason } from "#/organization/to-reschedule.ts";
import { formatDateTime, practiceTimeZone } from "#/lib/dates.ts";

// The "to reschedule" list (ui: "Turnos a reprogramar"): future appointments
// that time off, a closure or a schedule change left outside working time, of
// someone deactivated or in a deactivated place, soonest first, for reception
// to call each patient.
// Each one is rescheduled or cancelled in a dialog over the list; one of
// someone deactivated cannot take a new time until they are reactivated, and
// one in a deactivated place is told why free times may be missing.

export const Route = createFileRoute("/_app/a-reprogramar/")({
  head: () => ({ meta: [{ title: "Turnos a reprogramar · mirana" }] }),
  loader: () => getToReschedule(),
  component: ToRescheduleList,
});

const refusalMessages = {
  unauthenticated: "Tu sesión terminó. Ingresá de nuevo.",
  forbidden:
    "Solo recepción, un administrador o un profesional pueden ver los turnos a reprogramar.",
  mustChangePassword: "Elegí una contraseña nueva para continuar.",
};

const reasonLabels: Record<ToRescheduleReason, string> = {
  timeOff: "El profesional tiene una ausencia",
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
  const result = Route.useLoaderData();

  if (!result.ok) {
    return <RefusalMessage message={refusalMessages[result.reason]} />;
  }
  return (
    <div className="flex flex-col gap-6">
      {result.appointments.length === 0 ? (
        <EmptyState
          icon={CalendarSyncIcon}
          title="Sin turnos para reprogramar"
          description="Todavía no hay turnos para mover o cancelar. No hace falta hacer nada."
        />
      ) : (
        <ul className="flex flex-col divide-y rounded-xl border">
          {result.appointments.map((entry) => (
            <EntryRow key={entry.id} entry={entry} />
          ))}
        </ul>
      )}
    </div>
  );
}

/** Why the entry cannot move yet, or what else would bring free times back. */
function entryNote(reason: ToRescheduleReason): string | null {
  if (blockedReasons.includes(reason)) {
    return "No se puede reprogramar hasta que un administrador lo reactive.";
  }
  const placeRemedy = placeRemedies[reason];
  return placeRemedy
    ? `Solo hay horarios libres en consultorios activos. Si no aparece ninguno, un administrador puede ${placeRemedy} o cargarle otro horario al profesional.`
    : null;
}

function EntryRow({ entry }: { entry: ToRescheduleEntry }) {
  const note = entryNote(entry.reason);
  return (
    <li className="flex flex-wrap items-center gap-4 p-4">
      <div
        className={cn("h-10 w-1 shrink-0 rounded-full", practitionerColorClasses[entry.color])}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-sm">
        <p className="font-medium">
          {formatDateTime(entry.start, practiceTimeZone)} · {entry.patientName}
        </p>
        <p className="text-muted-foreground">
          {entry.practitioner.displayName} · {entry.medicalServiceName} · {entry.roomName}
        </p>
        <p className="text-muted-foreground">{reasonLabels[entry.reason]}</p>
        {note && <p className="text-muted-foreground">{note}</p>}
      </div>
      <EntryActions entry={entry} />
    </li>
  );
}

function EntryActions({ entry }: { entry: ToRescheduleEntry }) {
  const reschedule = useFormDialog();
  const cancel = useFormDialog();
  const refresh = useRefresh();
  const common = { appointmentId: entry.id, onDone: () => void refresh() };
  return (
    <div className="flex gap-2">
      {!blockedReasons.includes(entry.reason) && (
        <Button variant="outline" size="sm" onClick={() => reschedule.show()}>
          Reprogramar
        </Button>
      )}
      <Button variant="outline" size="sm" onClick={() => cancel.show()}>
        Cancelar turno
      </Button>
      {reschedule.mounted && (
        <RescheduleDialog key={reschedule.opening} {...common} dialog={reschedule} />
      )}
      {cancel.mounted && <CancelDialog key={cancel.opening} {...common} dialog={cancel} />}
    </div>
  );
}
