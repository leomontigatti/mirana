import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";

import {
  ActionsMenu,
  activeRecord,
  ArchivedAlert,
  ErrorAlert,
  RefusalMessage,
} from "#/components/admin-form.tsx";
import { AlertStack } from "#/components/alert-stack.tsx";
import { PageCrumbs } from "#/components/app-breadcrumbs.tsx";
import type { RecordHeader } from "#/components/form-page.tsx";
import { PageHeader } from "#/components/page-header.tsx";
import { CoverageCard } from "#/components/patient-coverages.tsx";
import { IncompleteAlert } from "#/components/patient-form.tsx";
import { GuardiansCard, MinorPrompt } from "#/components/patient-guardians.tsx";
import { patientRefusalMessages } from "#/components/patient-save.ts";
import { patientSearchQueries } from "#/components/patient-search.ts";
import { Badge } from "#/components/ui/badge.tsx";
import { nextAppointment } from "#/lib/appointment-statuses.ts";
import { patientBadges, patientName } from "#/lib/patients.ts";
import { getPatientAppointments } from "#/server/appointments.functions.ts";
import { getCoverages } from "#/server/coverages.functions.ts";
import { getGuardians } from "#/server/guardians.functions.ts";
import { getInsurers } from "#/server/insurers.functions.ts";
import { getPatientEditors } from "#/server/patient-editors.functions.ts";
import {
  changePatientActive,
  getPatientChanges,
  getPatientDetails,
  getPatientUpcomingCount,
} from "#/server/patients.functions.ts";
import type { Patient, PatientIdentity } from "#/organization/patients.ts";

import { ActivityCard } from "#/routes/_app/pacientes/-patient-activity.tsx";
import { IdentityData, PatientData } from "#/routes/_app/pacientes/-patient-data.tsx";
import { EditorsCard } from "#/routes/_app/pacientes/-patient-editors.tsx";
import {
  NewAppointmentButton,
  NextAppointment,
} from "#/routes/_app/pacientes/-patient-next-appointment.tsx";
import {
  ConversationMenuItem,
  useWhatsappConsent,
  WhatsappAlert,
  WhatsappMenuItem,
} from "#/routes/_app/pacientes/-patient-whatsapp.tsx";

export const Route = createFileRoute("/_app/pacientes/$patientId")({
  loader: async ({ params, context }) => {
    const data = { patientId: params.patientId };
    const [details, coverages, guardians, editors, history, appointments, insurers] =
      await Promise.all([
        getPatientDetails({ data }),
        getCoverages({ data }),
        getGuardians({ data }),
        getPatientEditors({ data }),
        context.viewer.roles.includes("admin") ? getPatientChanges({ data }) : null,
        getPatientAppointments({ data }),
        getInsurers({ data: { includeInactive: false } }),
      ]);
    // When it was read, which says how far the next appointment is.
    const readAt = new Date();
    return { details, coverages, guardians, editors, history, appointments, insurers, readAt };
  },
  head: ({ loaderData }) => ({
    meta: [
      {
        title: loaderData?.details.ok
          ? `${patientName(loaderData.details.patient)} · mirana`
          : "Pacientes · mirana",
      },
    ],
  }),
  staticData: { crumbs: Crumbs },
  component: PatientScreen,
});

function PatientScreen() {
  const { details } = Route.useLoaderData();
  if (!details.ok) {
    return <RefusalMessage message={patientRefusalMessages[details.reason]} />;
  }
  // Keyed by patient: a link to another patient stays on this route, and must
  // not carry one patient's dialogs or messages over.
  return details.inFull ? (
    <PatientPage key={details.patient.id} {...details} />
  ) : (
    <IdentityPage key={details.patient.id} patient={details.patient} />
  );
}

type PatientDetails = Extract<
  Awaited<ReturnType<typeof getPatientDetails>>,
  { ok: true; inFull: true }
>;

/**
 * The page of a patient the viewer does not edit (docs/domain/patients.md §
 * Editors): their name and document, `Nuevo turno`, the viewer's own
 * appointments with them, and who edits them, to ask for the rest.
 */
function IdentityPage({ patient }: { patient: PatientIdentity }) {
  const editors = usePatientEditors();
  return (
    <div className="flex flex-col gap-6">
      <PageHeader actions={<NewAppointmentButton patient={patient} />} />
      <CardsLayout>
        <IdentityData patient={patient} />
        <EditorsCard patientId={patient.id} editors={editors} />
      </CardsLayout>
    </div>
  );
}

/**
 * The patient's page, to read: titled by their name with their states,
 * `Acciones` and `Nuevo turno` beside it, what to notice about them, and their
 * cards, each edited in a dialog over it. Every member edits a patient; only an
 * admin archives one.
 */
function PatientPage({ patient, conversationId, optOutPendingSince }: PatientDetails) {
  const { whatsappOn } = Route.useRouteContext();
  const { guardians } = usePatientLists();
  const consent = useWhatsappConsent(patient.id);
  const record = usePatientRecord(patient, consent, conversationId);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        status={record.status}
        actions={
          <>
            {record.actions?.(false)}
            {patient.active && <NewAppointmentButton patient={patient} />}
          </>
        }
      />
      <AlertStack>
        {record.error && <ErrorAlert message={record.error} />}
        {record.alert}
        {patient.incompletePatient && <IncompleteAlert />}
        <MinorPrompt patient={patient} guardians={guardians} />
        {whatsappOn && (
          <WhatsappAlert
            patient={patient}
            optOutPendingSince={optOutPendingSince}
            consent={consent}
          />
        )}
      </AlertStack>
      <PatientCards patient={patient} />
    </div>
  );
}

const noAppointments = { upcoming: [], past: [] };

/** The patient's editors as the loader read them, a refused read as none. */
function usePatientEditors() {
  const { editors } = Route.useLoaderData();
  return editors.ok ? editors.editors : [];
}

/** What the loader read of the patient, a refused read as none. */
function usePatientLists() {
  const { coverages, guardians, insurers, appointments, history, readAt } = Route.useLoaderData();
  return {
    readAt,
    coverages: coverages.ok ? coverages.coverages : [],
    guardians: guardians.ok ? guardians.guardians : [],
    insurers: insurers.ok ? insurers.insurers : [],
    appointments: appointments.ok ? appointments : noAppointments,
    history: history?.ok ? history : null,
  };
}

/**
 * On a phone one column, in the order it is read: the next appointment, the
 * patient's data, coverage, guardians and editors, and the activity. From `lg` two, the
 * data beside the other two, whose second row takes what height is left, so
 * neither column leaves a gap for the other's.
 */
function PatientCards({ patient }: { patient: Patient }) {
  const { coverages, guardians, insurers } = usePatientLists();
  const editors = usePatientEditors();
  return (
    <CardsLayout>
      <PatientData
        patient={patient}
        toGuardian={guardians.some((guardian) => guardian.messageContact)}
      />
      <CoverageCard patientId={patient.id} coverage={coverages[0] ?? null} insurers={insurers} />
      <GuardiansCard patient={patient} guardians={guardians} />
      <EditorsCard patientId={patient.id} editors={editors} />
    </CardsLayout>
  );
}

/** The next appointment and the activity, with `children`, the patient's cards, beside them. */
function CardsLayout({ children }: { children: ReactNode }) {
  const { appointments, history, readAt } = usePatientLists();
  return (
    <div className="flex flex-col gap-4 lg:grid lg:grid-cols-3 lg:grid-rows-rest lg:items-start">
      <div className="lg:col-span-2">
        <NextAppointment appointment={nextAppointment(appointments.upcoming)} now={readAt} />
      </div>
      <div className="flex flex-col gap-4 lg:col-start-3 lg:row-span-2 lg:row-start-1">
        {children}
      </div>
      <div className="lg:col-span-2">
        <ActivityCard appointments={appointments} history={history} />
      </div>
    </div>
  );
}

/**
 * The patient's header: their state and what else to notice beside the name,
 * and `Acciones` with their conversation, their WhatsApp (while the deployment
 * has it on) and, for an admin, the archive; and, while they are archived, the alert that says so, with
 * `Restaurar` for an admin only.
 */
function usePatientRecord(
  patient: Patient,
  consent: ReturnType<typeof useWhatsappConsent>,
  conversationId: string | null,
): RecordHeader {
  const { viewer, whatsappOn } = Route.useRouteContext();
  const toggle = consent.action;
  const queryClient = useQueryClient();
  // With WhatsApp off (`src/lib/whatsapp-switch.ts`) its conversation and consent leave the menu.
  const items = whatsappOn ? (
    <>
      {conversationId && <ConversationMenuItem conversationId={conversationId} />}
      <WhatsappMenuItem patient={patient} consent={consent} />
    </>
  ) : undefined;

  async function changeActive(active: boolean) {
    const changed = await toggle.run(() =>
      changePatientActive({ data: { id: patient.id, active } }),
    );
    if (changed) {
      // A search cached before the change would still list the patient as they were.
      await queryClient.invalidateQueries({ queryKey: patientSearchQueries });
    }
  }

  const record = activeRecord({
    active: patient.active,
    ending: "o",
    archived: archivedPatient,
    toggle,
    onChange: (active) => void changeActive(active),
    deactivation: {
      question: `¿Archivar a ${patientName(patient)}?`,
      countUpcoming: () => getPatientUpcomingCount({ data: { id: patient.id } }),
    },
    items,
  });
  const status = (
    <>
      {record.status}
      <PatientBadges patient={patient} />
    </>
  );
  if (viewer.roles.includes("admin")) {
    return { ...record, status };
  }
  return {
    status,
    actions: (busy) => items && <ActionsMenu disabled={busy}>{items}</ActionsMenu>,
    error: toggle.error,
    alert: patient.active ? undefined : <ArchivedAlert notice={archivedPatient} ending="o" />,
  };
}

const archivedPatient = {
  title: "Paciente archivado",
  consequence: "No aparece en las listas ni se le pueden dar turnos.",
};

/** What else to notice about the patient, beside their state: missing data, a minor without a guardian. */
function PatientBadges({ patient }: { patient: Patient }) {
  return patientBadges(patient).map((badge) => (
    <Badge key={badge.label} variant={badge.variant}>
      {badge.label}
    </Badge>
  ));
}

function Crumbs() {
  const { details } = Route.useLoaderData();
  return <PageCrumbs items={[{ label: details.ok ? patientName(details.patient) : "Paciente" }]} />;
}
