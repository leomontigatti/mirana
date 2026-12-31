import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@ui-sdk/react/collapsible";
import { cn } from "cn";
import { ChevronRightIcon, PencilIcon } from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";

import { Badge } from "#/components/ui/badge.tsx";
import type { BadgeVariant } from "#/components/ui/badge.tsx";
import { RecordCard } from "#/components/ui/record-card.tsx";
import { ViewButtons } from "#/components/ui/view-buttons.tsx";
import { appointmentStatusLabels, cancellationText } from "#/lib/appointment-statuses.ts";
import type { AppointmentStatus } from "#/lib/appointments.ts";
import { assistantUserId } from "#/lib/audit-fields.ts";
import {
  formatDate,
  formatDateTime,
  formatTime,
  formatWeekday,
  practiceTimeZone,
} from "#/lib/dates.ts";
import { historyChanges, historyTitle } from "#/lib/patients.ts";
import type { PatientAppointment } from "#/organization/appointments.ts";
import type { HistoryEntry } from "#/organization/patient-history.ts";

// The patient page's `Actividad`: `Turnos`, the upcoming ones soonest first and then the past ones;
// and, for an admin, `Cambios`, the changes to their data.

interface Appointments {
  upcoming: PatientAppointment[];
  past: PatientAppointment[];
}

interface History {
  entries: HistoryEntry[];
  names: Record<string, string>;
}

const views = [
  { value: "appointments", label: "Turnos" },
  { value: "changes", label: "Cambios" },
] as const;

/** `Actividad`, its two parts one at a time; `history` is null for who may not read it. */
export function ActivityCard(props: { appointments: Appointments; history: History | null }) {
  const { appointments, history } = props;
  const [view, setView] = useState<(typeof views)[number]["value"]>("appointments");
  return (
    <RecordCard
      title="Actividad"
      action={
        history && (
          <ViewButtons
            label="Qué actividad mostrar"
            views={views}
            value={view}
            onChange={setView}
          />
        )
      }
    >
      {/* It scrolls by itself, so a long one leaves the rest of the page near. */}
      <div className="-mx-1 max-h-96 overflow-y-auto px-1">
        {history && view === "changes" ? (
          <Changes history={history} />
        ) : (
          <AppointmentTimeline {...appointments} />
        )}
      </div>
    </RecordCard>
  );
}

const Empty = (props: { children: ReactNode }) => (
  <p className="text-muted-foreground">{props.children}</p>
);

/** Every appointment, joined by a line down their dots. */
function AppointmentTimeline({ upcoming, past }: Appointments) {
  const appointments = [...upcoming, ...past];
  if (appointments.length === 0) {
    return <Empty>No tiene turnos.</Empty>;
  }
  return (
    <ol className="flex flex-col">
      {appointments.map((one) => (
        <AppointmentRow key={one.id} appointment={one} />
      ))}
    </ol>
  );
}

/**
 * Each status in its own colour: what is still ahead in blue, confirmed in
 * green, in the waiting room in amber, a no-show in red; what is over in grey.
 */
const statusVariants: Record<AppointmentStatus, BadgeVariant> = {
  booked: "info",
  confirmed: "success",
  checkedIn: "warning",
  attended: "secondary",
  noShow: "destructive",
  cancelled: "secondary",
};

/** `Martes 16/12/2026 · 09:30`: the year too, as the list goes back through them. */
function shortWhen(instant: Date) {
  const day = `${formatWeekday(instant, practiceTimeZone)} ${formatDate(instant, practiceTimeZone)}`;
  return `${day} · ${formatTime(instant, practiceTimeZone)}`;
}

/** An appointment: what and with whom; when, where and why it was cancelled; its status. */
function AppointmentRow({ appointment }: { appointment: PatientAppointment }) {
  const details = [
    shortWhen(appointment.start),
    appointment.roomName,
    cancellationText(appointment),
  ];
  return (
    <li className="group/row relative flex gap-3 pb-4 last:pb-0">
      <span
        aria-hidden="true"
        className="bg-border absolute top-5 bottom-0 left-1.5 w-px group-last/row:hidden"
      />
      <span
        aria-hidden="true"
        className={cn(
          "bg-card relative mt-1 size-3 shrink-0 rounded-full border-2",
          appointment.status === "noShow" ? "border-destructive" : "border-border",
        )}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex items-start gap-2">
          <p className="min-w-0 flex-1">
            <span className="font-medium">{appointment.medicalServiceName}</span>
            <span className="text-muted-foreground"> · {appointment.practitionerName}</span>
          </p>
          <div className="flex shrink-0 flex-wrap justify-end gap-1">
            {appointment.overbooking && <Badge variant="outline">Sobreturno</Badge>}
            <Badge variant={statusVariants[appointment.status]}>
              {appointmentStatusLabels[appointment.status]}
            </Badge>
          </div>
        </div>
        <p className="text-muted-foreground">{details.filter(Boolean).join(" · ")}</p>
      </div>
    </li>
  );
}

function Changes({ history }: { history: History }) {
  if (history.entries.length === 0) {
    return <Empty>No hay cambios.</Empty>;
  }
  return (
    <ul className="flex flex-col gap-3">
      {history.entries.map((entry) => (
        <ChangeLine key={entry.id} entry={entry} names={history.names} />
      ))}
    </ul>
  );
}

/** Who made an entry's change: a member, the assistant on a patient's yes, or a member since removed. */
function authorOf(entry: HistoryEntry) {
  if (entry.userId === assistantUserId) {
    return "Asistente";
  }
  return entry.userName ?? "Usuario eliminado";
}

/** A change to the patient's data: what, when and who; it opens on each field's before and after. */
function ChangeLine(props: { entry: HistoryEntry; names: Record<string, string> }) {
  const { entry } = props;
  return (
    <li>
      <Collapsible>
        <CollapsibleTrigger className="group/change focus-visible:ring-ring/50 flex w-full items-start gap-2 rounded-md text-start outline-none focus-visible:ring-3">
          <PencilIcon aria-hidden="true" className="text-muted-foreground mt-0.5 size-4 shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="font-medium underline-offset-4 group-hover/change:underline">
              {historyTitle(entry)}
            </span>
            <span className="text-muted-foreground block">
              {formatDateTime(entry.createdAt, practiceTimeZone)} · {authorOf(entry)}
            </span>
          </span>
          <ChevronRightIcon
            aria-hidden="true"
            className="text-muted-foreground mt-0.5 size-4 shrink-0 transition-transform duration-150 group-aria-expanded/change:rotate-90 motion-reduce:transition-none"
          />
        </CollapsibleTrigger>
        <CollapsiblePanel>
          <dl className="mt-2 ml-6 flex flex-col gap-1">
            {historyChanges(entry, props.names).map((change) => (
              <div key={change.field} className="flex flex-wrap gap-x-1">
                <dt className="text-muted-foreground">{change.field}:</dt>
                <dd className="min-w-0 wrap-anywhere">
                  {change.before === null ? "" : `${change.before} → `}
                  {change.after}
                </dd>
              </div>
            ))}
          </dl>
        </CollapsiblePanel>
      </Collapsible>
    </li>
  );
}
