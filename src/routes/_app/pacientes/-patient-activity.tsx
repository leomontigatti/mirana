import { PencilIcon } from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";

import { Badge } from "#/components/shadcn/badge.tsx";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "#/components/shadcn/card.tsx";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "#/components/shadcn/tabs.tsx";
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "#/components/shadcn/trace.tsx";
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
import { cn } from "cn";

// The patient page's `Actividad`: `Turnos`, the upcoming ones soonest first and
// then the past ones; and, for an admin, `Cambios`, the changes to their data.

interface Appointments {
  upcoming: PatientAppointment[];
  past: PatientAppointment[];
}

interface History {
  entries: HistoryEntry[];
  names: Record<string, string>;
}

/** `Actividad`, its two parts one at a time; `history` is null for who may not read it. */
export function ActivityCard(props: { appointments: Appointments; history: History | null }) {
  const [shown, setShown] = useState("turnos");
  const { history } = props;
  return (
    <Tabs value={shown} onValueChange={(value: string) => setShown(value)}>
      <Card>
        <CardHeader>
          <CardTitle>Actividad</CardTitle>
          {history && (
            <CardAction>
              <TabsList>
                <TabsTrigger value="turnos">Turnos</TabsTrigger>
                <TabsTrigger value="cambios">Cambios</TabsTrigger>
              </TabsList>
            </CardAction>
          )}
        </CardHeader>
        <CardContent className="max-h-96 overflow-y-auto">
          {history ? (
            <>
              <TabsContent value="turnos">
                <AppointmentTimeline {...props.appointments} />
              </TabsContent>
              <TabsContent value="cambios">
                <HistoryTrace history={history} />
              </TabsContent>
            </>
          ) : (
            <AppointmentTimeline {...props.appointments} />
          )}
        </CardContent>
      </Card>
    </Tabs>
  );
}

const Empty = (props: { children: ReactNode }) => (
  <p className="text-muted-foreground text-sm">{props.children}</p>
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
const statusVariants: Record<
  AppointmentStatus,
  "info" | "success" | "warning" | "destructive" | "secondary"
> = {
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
        aria-hidden
        className="bg-border absolute top-5 bottom-0 left-1.5 w-px group-last/row:hidden"
      />
      <span
        aria-hidden
        className={cn(
          "bg-card relative mt-1 size-3 shrink-0 rounded-full border-2",
          appointment.status === "noShow" ? "border-destructive" : "border-border",
        )}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-sm">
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

/** `Cambios`, each opening on its fields. */
function HistoryTrace({ history }: { history: History }) {
  if (history.entries.length === 0) {
    return <Empty>No hay cambios.</Empty>;
  }
  return (
    <Trace>
      {history.entries.map((entry) => (
        <ChangeLine key={entry.id} entry={entry} names={history.names} />
      ))}
    </Trace>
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
    <TraceCollapsible>
      <TraceCollapsibleTrigger>
        <TraceLine>
          <TraceIcon>
            <PencilIcon />
          </TraceIcon>
          <TraceTitle>{historyTitle(entry)}</TraceTitle>
          <TraceDescription>
            {formatDateTime(entry.createdAt, practiceTimeZone)} · {authorOf(entry)}
          </TraceDescription>
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent>
        <ul className="text-sm">
          {historyChanges(entry, props.names).map((change) => (
            <li key={change.field}>
              {change.field}: {change.before === null ? "" : `${change.before} → `}
              {change.after}
            </li>
          ))}
        </ul>
      </TraceCollapsibleContent>
    </TraceCollapsible>
  );
}
