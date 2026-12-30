import { createFileRoute } from "@tanstack/react-router";
import { ClockIcon } from "lucide-react";

import { PractitionerList } from "#/components/practitioner-list.tsx";
import { loaded } from "#/lib/loaded.ts";
import { getSchedulePractitioners } from "#/server/schedules.functions.ts";

export const Route = createFileRoute("/_app/horarios/")({
  head: () => ({ meta: [{ title: "Horarios · mirana" }] }),
  staticData: { hasOwnTopBar: true },
  loader: async () => loaded(await getSchedulePractitioners()),
  component: Practitioners,
});

function Practitioners() {
  const { practitioners } = Route.useLoaderData();
  return (
    <PractitionerList
      title="Horarios"
      icon={ClockIcon}
      to="/horarios/$practitionerId"
      practitioners={practitioners}
    />
  );
}
