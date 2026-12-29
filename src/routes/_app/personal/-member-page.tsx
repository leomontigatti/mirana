import { useRouter } from "@tanstack/react-router";
import { ArchiveIcon, ArchiveRestoreIcon, KeyRoundIcon } from "lucide-react";
import { useState } from "react";

import { ArchivedBadge } from "#/components/archived.tsx";
import { ColorSwatch } from "#/components/color-swatch.tsx";
import { serverAnswer, shownPath } from "#/components/save-failure.ts";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { ConfirmDialog } from "#/components/ui/confirm-dialog.tsx";
import { DropdownMenuItem, DropdownMenuSeparator } from "#/components/ui/dropdown-menu.tsx";
import { Facts } from "#/components/ui/facts.tsx";
import { RecordCard } from "#/components/ui/record-card.tsx";
import { ActionsMenu, EditButton, RecordPage } from "#/components/ui/record-page.tsx";
import { toast } from "#/components/ui/toast.ts";
import { useDialog } from "#/hooks/use-dialog.ts";
import { useRefresh } from "#/hooks/use-refresh.ts";
import { upcomingAppointmentsNotice } from "#/lib/appointments.ts";
import { practitionerColorLabels } from "#/lib/practitioner-colors.ts";
import { rolesLabel } from "#/lib/staff.ts";
import type { PractitionerSettings, StaffMember } from "#/organization/staff.ts";
import { changeMemberActive, getMemberUpcomingCount } from "#/server/staff.functions.ts";

import {
  PractitionerDialog,
  RolesDialog,
  StartingPasswordDialog,
} from "#/routes/_app/personal/-member-forms.tsx";
import { staffRefusals } from "#/routes/_app/personal/-refusals.ts";

/** Archives and restores, and says what the server refused: in an alert what has to be fixed first. */
function useArchiving({ memberId }: StaffMember) {
  const router = useRouter();
  const refresh = useRefresh();
  const asking = useDialog();
  const [isChanging, setChanging] = useState(false);
  const [upcoming, setUpcoming] = useState(0);
  const [refusal, setRefusal] = useState<string | null>(null);

  async function setActive(active: boolean) {
    setChanging(true);
    setRefusal(null);
    const answer = await serverAnswer("member-active", shownPath(router), () =>
      changeMemberActive({ data: { memberId, active } }),
    );
    if (answer?.ok) {
      await refresh();
    } else if (answer?.reason === "lastClinicalContact") {
      setRefusal(staffRefusals[answer.reason].text);
    } else if (answer) {
      toast.destructive(staffRefusals[answer.reason].text);
    }
    setChanging(false);
  }

  /** Asks first, once it knows how many appointments it leaves with nobody. */
  async function request() {
    setChanging(true);
    const answer = await serverAnswer("member-upcoming", shownPath(router), () =>
      getMemberUpcomingCount({ data: { memberId } }),
    );
    setChanging(false);
    if (answer?.ok) {
      setUpcoming(answer.count);
      asking.show();
    } else if (answer) {
      toast.destructive(staffRefusals[answer.reason].text);
    }
  }

  return { asking: asking.shown, isChanging, upcoming, refusal, setActive, request };
}

export function MemberPage({ member, isOwn }: { member: StaffMember; isOwn: boolean }) {
  const { name, active, roles } = member;
  const editing = useDialog();
  const assigning = useDialog();
  const archiving = useArchiving(member);
  const { isChanging, upcoming, refusal, setActive } = archiving;
  // Their settings stay saved when they stop being a practitioner, and show again if they are one.
  const settings = roles.includes("practitioner") ? member.practitioner : null;

  return (
    <RecordPage
      title={name}
      parent={{ label: "Personal", to: "/personal" }}
      status={<ArchivedBadge active={active} ending="o" />}
      alert={
        <>
          {refusal && (
            <Alert variant="destructive">
              <AlertTitle>No se archivó</AlertTitle>
              <AlertDescription>{refusal}</AlertDescription>
            </Alert>
          )}
          {!active && (
            <Alert variant="info" role="status">
              <AlertTitle>Persona archivada</AlertTitle>
              <AlertDescription>
                No puede ingresar a mirana y, si atiende, no se le dan turnos.
              </AlertDescription>
              <AlertAction>
                <Button variant="link" pending={isChanging} onClick={() => void setActive(true)}>
                  Restaurar
                </Button>
              </AlertAction>
            </Alert>
          )}
        </>
      }
      actions={
        <ActionsMenu>
          {!isOwn && (
            <>
              <DropdownMenuItem value="password" onClick={assigning.show}>
                <KeyRoundIcon aria-hidden="true" /> Asignar contraseña inicial
              </DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          )}
          {active ? (
            <DropdownMenuItem
              value="archive"
              destructive
              disabled={isChanging}
              onClick={() => void archiving.request()}
            >
              <ArchiveIcon aria-hidden="true" /> Archivar
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem
              value="restore"
              disabled={isChanging}
              onClick={() => void setActive(true)}
            >
              <ArchiveRestoreIcon aria-hidden="true" /> Restaurar
            </DropdownMenuItem>
          )}
        </ActionsMenu>
      }
    >
      <RecordCard title="Datos" action={<EditButton onClick={editing.show} />}>
        <Facts
          facts={[
            { label: "Correo", value: member.email, wide: true },
            { label: "Roles", value: rolesLabel(roles) },
          ]}
        />
      </RecordCard>
      {settings && <PractitionerCard member={member} settings={settings} />}
      <RolesDialog member={member} {...editing.shown} />
      <StartingPasswordDialog member={member} {...assigning.shown} />
      <ConfirmDialog
        {...archiving.asking}
        title={`¿Archivar a ${name}?`}
        description={`No va a poder ingresar a mirana hasta que se restaure.${upcoming > 0 ? ` ${upcomingAppointmentsNotice(upcoming)}` : ""}`}
        confirmLabel="Archivar"
        onConfirm={() => setActive(false)}
      />
    </RecordPage>
  );
}

function PractitionerCard(props: { member: StaffMember; settings: PractitionerSettings }) {
  const { member, settings } = props;
  const editing = useDialog();
  return (
    <RecordCard title="Profesional" action={<EditButton onClick={editing.show} />}>
      <Facts
        facts={[
          { label: "Nombre a mostrar", value: settings.displayName },
          { label: "Especialidad", value: settings.specialty },
          { label: "Intervalo de turnos", value: `${settings.gridMinutes} minutos` },
          {
            label: "Color en la agenda",
            value: (
              <span className="flex items-center gap-2">
                <ColorSwatch color={settings.color} />
                {practitionerColorLabels[settings.color]}
              </span>
            ),
          },
          { label: "Lleva historias clínicas", value: settings.keepsClinicalRecords ? "Sí" : "No" },
        ]}
      />
      <PractitionerDialog member={member} settings={settings} {...editing.shown} />
    </RecordCard>
  );
}
