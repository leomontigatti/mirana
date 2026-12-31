import { useQueryClient } from "@tanstack/react-query";
import { Link, useRouteContext } from "@tanstack/react-router";
import {
  ArchiveIcon,
  ArchiveRestoreIcon,
  MessageCircleIcon,
  MessageCircleOffIcon,
  MessagesSquareIcon,
} from "lucide-react";
import { useState } from "react";

import { ArchivedBadge } from "#/components/archived.tsx";
import { patientRefusals } from "#/components/patient-problems.ts";
import { patientSearchQueries } from "#/components/patient-search.ts";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Badge } from "#/components/ui/badge.tsx";
import { Button } from "#/components/ui/button.tsx";
import { ConfirmDialog } from "#/components/ui/confirm-dialog.tsx";
import { DropdownMenuItem, DropdownMenuSeparator } from "#/components/ui/dropdown-menu.tsx";
import { ActionsMenu } from "#/components/ui/record-page.tsx";
import { useDialog } from "#/hooks/use-dialog.ts";
import { useRefresh } from "#/hooks/use-refresh.ts";
import { useToastAction } from "#/hooks/use-toast-action.ts";
import { upcomingAppointmentsNotice } from "#/lib/appointments.ts";
import { patientBadges, patientName } from "#/lib/patients.ts";
import type { Guardian } from "#/organization/guardians.ts";
import type { Patient } from "#/organization/patients.ts";
import {
  changePatientActive,
  changeWhatsappConsent,
  getPatientUpcomingCount,
} from "#/server/patients.functions.ts";

import { WhatsappAlert } from "#/routes/_app/pacientes/-patient-whatsapp.tsx";

/** What is done to the patient as a whole, one at a time: the archive, and their WhatsApp. */
export function usePatientActions({ id }: Patient) {
  const refresh = useRefresh();
  const queryClient = useQueryClient();
  const { isRunning, run } = useToastAction("patient-actions", patientRefusals);
  const asking = useDialog();
  const [upcoming, setUpcoming] = useState(0);

  const setActive = (active: boolean) =>
    run(
      () => changePatientActive({ data: { id, active } }),
      async () => {
        // A search made before would still list them as they were.
        void queryClient.invalidateQueries({ queryKey: patientSearchQueries });
        await refresh();
      },
    );

  return {
    isRunning,
    asking: asking.shown,
    upcoming,
    setActive,
    /** Asks first only when it leaves appointments behind. */
    archive: async () => {
      let count = 0;
      const isKnown = await run(
        () => getPatientUpcomingCount({ data: { id } }),
        (answer: { ok: true; count: number }) => {
          count = answer.count;
        },
      );
      if (isKnown && count > 0) {
        setUpcoming(count);
        asking.show();
      } else if (isKnown) {
        await setActive(false);
      }
    },
    setWhatsapp: (whatsappConsent: boolean) =>
      run(() => changeWhatsappConsent({ data: { patientId: id, whatsappConsent } }), refresh),
  };
}

type PatientActions = ReturnType<typeof usePatientActions>;

/** `Acciones`: their conversation and their WhatsApp, while the deployment has it on, and an admin's archive. */
export function PatientMenu(props: {
  patient: Patient;
  conversationId: string | null;
  actions: PatientActions;
}) {
  const { patient, conversationId, actions } = props;
  const { viewer, whatsappOn } = useRouteContext({ from: "/_app" });
  const isAdmin = viewer.roles.includes("admin");
  const { isRunning } = actions;
  return (
    <>
      {(whatsappOn || isAdmin) && (
        <ActionsMenu>
          {whatsappOn && conversationId && (
            <DropdownMenuItem
              value="conversation"
              render={<Link to="/conversaciones/$conversationId" params={{ conversationId }} />}
            >
              <MessagesSquareIcon aria-hidden="true" /> Ver conversación
            </DropdownMenuItem>
          )}
          {whatsappOn && (
            <DropdownMenuItem
              value="whatsapp"
              disabled={isRunning}
              onClick={() => void actions.setWhatsapp(!patient.whatsappConsent)}
            >
              {patient.whatsappConsent ? (
                <>
                  <MessageCircleOffIcon aria-hidden="true" /> Dejar de enviar por WhatsApp
                </>
              ) : (
                <>
                  <MessageCircleIcon aria-hidden="true" /> Volver a enviar por WhatsApp
                </>
              )}
            </DropdownMenuItem>
          )}
          {whatsappOn && isAdmin && <DropdownMenuSeparator />}
          {isAdmin && patient.active && (
            <DropdownMenuItem
              value="archive"
              destructive
              disabled={isRunning}
              onClick={() => void actions.archive()}
            >
              <ArchiveIcon aria-hidden="true" /> Archivar
            </DropdownMenuItem>
          )}
          {isAdmin && !patient.active && (
            <DropdownMenuItem
              value="restore"
              disabled={isRunning}
              onClick={() => void actions.setActive(true)}
            >
              <ArchiveRestoreIcon aria-hidden="true" /> Restaurar
            </DropdownMenuItem>
          )}
        </ActionsMenu>
      )}
      <ConfirmDialog
        {...actions.asking}
        title={`¿Archivar a ${patientName(patient)}?`}
        description={upcomingAppointmentsNotice(actions.upcoming)}
        confirmLabel="Archivar"
        onConfirm={() => actions.setActive(false)}
      />
    </>
  );
}

/** Beside the name: what is out of the ordinary. On a phone, only what no alert under it says too. */
export const PatientStatus = ({ patient }: { patient: Patient }) => (
  <>
    <span className="contents max-sm:hidden">
      <ArchivedBadge active={patient.active} ending="o" />
    </span>
    {patientBadges(patient).map(({ label, variant, hasAlert }) => (
      <Badge key={label} variant={variant} className={hasAlert ? "max-sm:hidden" : undefined}>
        {label}
      </Badge>
    ))}
  </>
);

/** What to notice about the patient before anything else. */
export function PatientAlerts(props: {
  patient: Patient;
  guardians: Guardian[];
  optOutPendingSince: number | null;
  actions: PatientActions;
}) {
  const { patient, actions } = props;
  const { viewer, whatsappOn } = useRouteContext({ from: "/_app" });
  const isAdmin = viewer.roles.includes("admin");
  return (
    <>
      {!patient.active && (
        <Alert variant="info" role="status">
          <AlertTitle>Paciente archivado</AlertTitle>
          <AlertDescription>No aparece en las listas ni se le pueden dar turnos.</AlertDescription>
          {isAdmin && (
            <AlertAction>
              <Button
                variant="link"
                disabled={actions.isRunning}
                onClick={() => void actions.setActive(true)}
              >
                Restaurar
              </Button>
            </AlertAction>
          )}
        </Alert>
      )}
      {patient.incompletePatient && (
        <Alert variant="warning" role="status">
          <AlertTitle>Paciente incompleto</AlertTitle>
          <AlertDescription>Falta la fecha de nacimiento.</AlertDescription>
        </Alert>
      )}
      {patient.minor && props.guardians.length === 0 && (
        <Alert variant="warning" role="status">
          <AlertTitle>Falta un responsable</AlertTitle>
          <AlertDescription>Es menor de edad.</AlertDescription>
        </Alert>
      )}
      {whatsappOn && (
        <WhatsappAlert
          patient={patient}
          optOutPendingSince={props.optOutPendingSince}
          isChanging={actions.isRunning}
          onChange={(consent) => void actions.setWhatsapp(consent)}
        />
      )}
    </>
  );
}
