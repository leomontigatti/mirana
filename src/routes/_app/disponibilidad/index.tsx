import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { CalendarSearchIcon } from "lucide-react";
import { useState } from "react";
import * as z from "zod";

import { NoPractitioners } from "#/components/practitioner-list.tsx";
import { SaveForm } from "#/components/save-form.tsx";
import { Alert, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Card, CardContent } from "#/components/ui/card.tsx";
import { DateInput } from "#/components/ui/date-time-input.tsx";
import { EmptyState } from "#/components/ui/empty-state.tsx";
import { Field } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { RecordCard } from "#/components/ui/record-card.tsx";
import { ListPage } from "#/components/ui/record-page.tsx";
import { Select } from "#/components/ui/select.tsx";
import type { Problems } from "#/hooks/use-save.ts";
import {
  availabilityProblems,
  availabilityViewOf,
  durationMinutesSchema,
  freeStartsByDay,
  freeTimesQueryOf,
} from "#/lib/availability.ts";
import type { AvailabilityView } from "#/lib/availability.ts";
import { practiceTimeZone } from "#/lib/dates.ts";
import { loaded } from "#/lib/loaded.ts";
import { commonRefusals } from "#/lib/refusal-text.ts";
import { today } from "#/lib/schedules.ts";
import type { AvailableStart } from "#/organization/availability.ts";
import type { SchedulePractitioner } from "#/organization/practitioners.ts";
import { getAvailabilityPractitioners, getFreeTimes } from "#/server/availability.functions.ts";

// What is being viewed lives in the URL, so a view can be reloaded and shared.
// A value that does not parse falls back to its default.
const searchSchema = z.object({
  profesional: z.uuid().optional().catch(undefined),
  fecha: z.iso.date().optional().catch(undefined),
  vista: z.enum(["dia", "semana"]).optional().catch(undefined),
  duracion: durationMinutesSchema.optional().catch(undefined),
});

export const Route = createFileRoute("/_app/disponibilidad/")({
  head: () => ({ meta: [{ title: "Disponibilidad · mirana" }] }),
  staticData: { hasOwnTopBar: true },
  validateSearch: searchSchema,
  loaderDeps: ({ search }) => search,
  loader: async ({ deps }) => {
    const { practitioners } = loaded(await getAvailabilityPractitioners());
    const query = availabilityViewOf(deps, practitioners, today(practiceTimeZone));
    const window = freeTimesQueryOf(query);
    return { practitioners, query, free: window ? await getFreeTimes({ data: window }) : null };
  },
  component: Availability,
});

/** What an address with someone else's practitioner, or none, is answered. */
const refusals = {
  ...commonRefusals,
  forbidden: {
    text: "Solo recepción, un administrador o el propio profesional pueden ver su disponibilidad.",
  },
  notFound: { text: "No encontramos a este profesional." },
};

function Availability() {
  const { practitioners, query, free } = Route.useLoaderData();
  return (
    <ListPage title="Disponibilidad">
      {practitioners.length === 0 ? (
        <NoPractitioners />
      ) : (
        <QueryForm
          // Another query starts its fields and their errors anew.
          key={JSON.stringify(query)}
          practitioners={practitioners}
          query={query}
        />
      )}
      {free?.ok === false && (
        <Alert variant="destructive">
          <AlertTitle>Sin disponibilidad para mostrar</AlertTitle>
          <AlertDescription>{refusals[free.reason].text}</AlertDescription>
        </Alert>
      )}
      {free?.ok && <FreeTimes starts={free.freeStarts} />}
    </ListPage>
  );
}

const views = [
  { value: "dia", label: "El día" },
  { value: "semana", label: "7 días desde la fecha" },
];

function QueryForm(props: { practitioners: SchedulePractitioner[]; query: AvailabilityView }) {
  const navigate = useNavigate();
  const { query } = props;
  const [problems, setProblems] = useState<Problems>(new Map());
  const [values, setValues] = useState({
    profesional: query.practitionerId ?? "",
    fecha: query.firstDate,
    vista: query.week ? "semana" : "dia",
    duracion: String(query.durationMinutes),
  });
  const change = (next: Partial<typeof values>) => setValues((held) => ({ ...held, ...next }));

  function submit() {
    const search = searchSchema.parse({ ...values, duracion: Number(values.duracion) });
    const wrong = availabilityProblems(search);
    setProblems(wrong);
    if (wrong.size === 0) {
      void navigate({ to: "/disponibilidad", search });
    }
  }

  return (
    <Card>
      <CardContent>
        <SaveForm
          problems={problems}
          isSaving={false}
          isWide
          submitLabel="Ver disponibilidad"
          onSubmit={submit}
        >
          <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Profesional" problem={problems.get("profesional")}>
              <Select
                options={props.practitioners.map(({ id, displayName }) => ({
                  value: id,
                  label: displayName,
                }))}
                value={values.profesional}
                placeholder="Elegí un profesional"
                onValueChange={(profesional) => change({ profesional })}
              />
            </Field>
            <Field label="Fecha" problem={problems.get("fecha")}>
              <DateInput value={values.fecha} onValueChange={(fecha) => change({ fecha })} />
            </Field>
            <Field label="Ver">
              <Select
                options={views}
                value={values.vista}
                onValueChange={(vista) => change({ vista })}
              />
            </Field>
            <Field label="Duración (minutos)" problem={problems.get("duracion")}>
              <Input
                inputMode="numeric"
                value={values.duracion}
                onValueChange={(duracion) => change({ duracion })}
              />
            </Field>
          </div>
        </SaveForm>
      </CardContent>
    </Card>
  );
}

type DayStart = ReturnType<typeof freeStartsByDay>[number]["starts"][number];

function byRoom(starts: DayStart[]) {
  const rooms = new Map<string, DayStart[]>();
  for (const start of starts) {
    rooms.set(start.roomName, [...(rooms.get(start.roomName) ?? []), start]);
  }
  return [...rooms];
}

function FreeTimes({ starts }: { starts: AvailableStart[] }) {
  if (starts.length === 0) {
    return (
      <EmptyState
        icon={CalendarSearchIcon}
        title="Sin horarios libres"
        description="No hay ninguno en esas fechas. Probá con otras."
      />
    );
  }
  return (
    <div className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {freeStartsByDay(starts).map((day) => (
        <RecordCard key={day.date} title={day.label}>
          <div className="flex flex-col gap-3">
            {byRoom(day.starts).map(([room, free]) => (
              <section key={room} className="flex flex-col gap-1">
                <h3 className="text-muted-foreground">{room}</h3>
                <ul className="flex flex-wrap gap-x-3 gap-y-1 font-medium">
                  {free.map(({ start, time }) => (
                    <li key={+start}>{time}</li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </RecordCard>
      ))}
    </div>
  );
}
