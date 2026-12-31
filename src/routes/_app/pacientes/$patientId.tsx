import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { CoverageCard } from "#/components/patient-coverages.tsx";
import { GuardiansCard } from "#/components/patient-guardians.tsx";
import { MissingRecord } from "#/components/ui/page-notice.tsx";
import { RecordPage } from "#/components/ui/record-page.tsx";
import { nextAppointment } from "#/lib/appointment-statuses.ts";
import { readOnVisit } from "#/lib/live-updates.ts";
import { loadedOrMissing } from "#/lib/loaded.ts";
import { patientName } from "#/lib/patients.ts";
import type { PatientIdentity } from "#/organization/patients.ts";

import { ActivityCard } from "#/routes/_app/pacientes/-patient-activity.tsx";
import { IdentityData, PatientData } from "#/routes/_app/pacientes/-patient-data.tsx";
import { EditorsCard } from "#/routes/_app/pacientes/-patient-editors.tsx";
import {
  NewAppointmentButton,
  NextAppointment,
} from "#/routes/_app/pacientes/-patient-next-appointment.tsx";
import { patientPageQuery } from "#/routes/_app/pacientes/-patient-page-query.ts";
import {
  PatientAlerts,
  PatientMenu,
  PatientStatus,
  usePatientActions,
} from "#/routes/_app/pacientes/-patient-page.tsx";

export const Route = createFileRoute("/_app/pacientes/$patientId")({
  head: () => ({ meta: [{ title: "Pacientes · mirana" }] }),
  staticData: { hasOwnTopBar: true },
  // Read on each visit too, as a save or another member's change may have come since.
  loader: ({ params, context }) =>
    readOnVisit(context.queryClient, patientPageQuery(context.viewer, params.patientId)),
  component: PatientScreen,
});

const parent = { label: "Pacientes", to: "/pacientes" } as const;

/** What the page shows of the patient, as last read. */
function usePatientPage() {
  const { viewer } = Route.useRouteContext();
  const { patientId } = Route.useParams();
  return useSuspenseQuery(patientPageQuery(viewer, patientId)).data;
}

function PatientScreen() {
  const details = loadedOrMissing(usePatientPage().details);
  if (!details) {
    return <MissingRecord title="No encontramos a este paciente" list={parent} />;
  }
  // Keyed by patient: a link to another patient stays on this route, and must
  // not carry one patient's dialogs over.
  return details.inFull ? (
    <PatientPage key={details.patient.id} {...details} />
  ) : (
    <IdentityPage key={details.patient.id} patient={details.patient} />
  );
}

type PatientDetails = Extract<
  ReturnType<typeof usePatientPage>["details"],
  { ok: true; inFull: true }
>;

const noAppointments = { upcoming: [], past: [] };

/** What was last read of the patient, a refused read as none. */
function usePatientLists() {
  const { coverages, guardians, editors, insurers, appointments, history, readAt } =
    usePatientPage();
  return {
    readAt,
    coverages: coverages.ok ? coverages.coverages : [],
    guardians: guardians.ok ? guardians.guardians : [],
    editors: editors.ok ? editors.editors : [],
    insurers: insurers.ok ? insurers.insurers : [],
    appointments: appointments.ok ? appointments : noAppointments,
    history: history?.ok ? history : null,
  };
}

/** The wide column: their next appointment and what has happened with them. */
function MainCards() {
  const { appointments, history, readAt } = usePatientLists();
  return (
    <>
      <NextAppointment appointment={nextAppointment(appointments.upcoming)} now={readAt} />
      <ActivityCard appointments={appointments} history={history} />
    </>
  );
}

const Page = (props: {
  patient: PatientIdentity;
  status?: ReactNode;
  alert?: ReactNode;
  actions: ReactNode;
  side: ReactNode;
}) => (
  <RecordPage
    title={patientName(props.patient)}
    parent={parent}
    status={props.status}
    alert={props.alert}
    actions={props.actions}
    side={props.side}
    mainFirst
  >
    <MainCards />
  </RecordPage>
);

/**
 * The page of a patient the viewer does not edit (docs/domain/patients.md §
 * Editors): their name and document, `Nuevo turno`, the viewer's own
 * appointments with them, and who edits them, to ask for the rest.
 */
function IdentityPage({ patient }: { patient: PatientIdentity }) {
  const { editors } = usePatientLists();
  return (
    <Page
      patient={patient}
      actions={<NewAppointmentButton patient={patient} />}
      side={
        <>
          <IdentityData patient={patient} />
          <EditorsCard patientId={patient.id} editors={editors} />
        </>
      }
    />
  );
}

/** Every member edits a patient, each card in a dialog over the page; only an admin archives one. */
function PatientPage({ patient, conversationId, optOutPendingSince }: PatientDetails) {
  const navigate = Route.useNavigate();
  const { coverages, guardians, editors, insurers } = usePatientLists();
  const actions = usePatientActions(patient);
  return (
    <Page
      patient={patient}
      status={<PatientStatus patient={patient} />}
      alert={
        <PatientAlerts
          patient={patient}
          guardians={guardians}
          optOutPendingSince={optOutPendingSince}
          actions={actions}
        />
      }
      actions={
        <>
          <PatientMenu patient={patient} conversationId={conversationId} actions={actions} />
          {patient.active && <NewAppointmentButton patient={patient} />}
        </>
      }
      side={
        <>
          <PatientData
            patient={patient}
            toGuardian={guardians.some((guardian) => guardian.messageContact)}
            onPick={(other) =>
              void navigate({ to: "/pacientes/$patientId", params: { patientId: other.id } })
            }
          />
          <CoverageCard
            patientId={patient.id}
            coverage={coverages[0] ?? null}
            insurers={insurers}
          />
          <GuardiansCard patient={patient} guardians={guardians} />
          <EditorsCard patientId={patient.id} editors={editors} />
        </>
      }
    />
  );
}
