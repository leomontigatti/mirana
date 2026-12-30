import { createFileRoute } from "@tanstack/react-router";
import { StethoscopeIcon } from "lucide-react";

import { PractitionerList } from "#/components/practitioner-list.tsx";
import { loaded } from "#/lib/loaded.ts";
import { getMedicalServicePractitioners } from "#/server/medical-services.functions.ts";

export const Route = createFileRoute("/_app/prestaciones/")({
  head: () => ({ meta: [{ title: "Prestaciones · mirana" }] }),
  staticData: { hasOwnTopBar: true },
  loader: async () => loaded(await getMedicalServicePractitioners()),
  component: Practitioners,
});

function Practitioners() {
  const { practitioners } = Route.useLoaderData();
  return (
    <PractitionerList
      title="Prestaciones"
      icon={StethoscopeIcon}
      to="/prestaciones/$practitionerId"
      practitioners={practitioners}
    />
  );
}
