import { PageCrumbs } from "#/components/app-top-bar.tsx";

/** A practitioner's schedules, linked, then the step a page under them takes. */
export function PractitionerStepCrumbs(props: {
  practitionerId: string;
  name: string | null;
  step: string;
}) {
  return (
    <PageCrumbs
      items={[
        {
          label: props.name ?? "Profesional",
          to: "/horarios/$practitionerId",
          params: { practitionerId: props.practitionerId },
        },
        { label: props.step },
      ]}
    />
  );
}
