import { useState } from "react";

import { ArchiveButton, RecordTitle } from "#/components/archived.tsx";
import { DialogQuestion, useDialogQuestion } from "#/components/dialog-question.tsx";
import { SaveForm } from "#/components/save-form.tsx";
import { Dialog, DialogContent, DialogHeader } from "#/components/ui/dialog.tsx";
import { Field } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { useArchivableForm } from "#/hooks/use-archivable-form.ts";
import { upcomingAppointmentsNotice } from "#/lib/appointments.ts";
import { problemsOf, textProblem } from "#/lib/form-text.ts";
import type { Room } from "#/organization/offices.ts";
import {
  addRoom,
  changeRoomActive,
  editRoom,
  getRoomUpcomingCount,
} from "#/server/offices.functions.ts";

import { officeRefusals } from "#/routes/_app/consultorios/-refusals.ts";

interface Edited {
  officeId: string;
  /** `null` for a new one. */
  room: Room | null;
}

/** A room, new or as listed: its name, and `Archivar` or `Restaurar`. */
export const RoomDialog = ({
  open,
  onOpenChange,
  ...edited
}: Edited & { open: boolean; onOpenChange: (open: boolean) => void }) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent>
      <RoomForm key={edited.room?.id} {...edited} onClose={() => onOpenChange(false)} />
    </DialogContent>
  </Dialog>
);

function RoomForm({ officeId, room, onClose }: Edited & { onClose: () => void }) {
  const [name, setName] = useState(room?.name ?? "");
  const form = useArchivableForm({
    tag: "room",
    refusals: officeRefusals,
    values: name,
    onClose,
  });
  const { question, ask, drop } = useDialogQuestion();

  const submit = () =>
    form.submit(problemsOf({ name: textProblem(name, 200) }), () =>
      room ? editRoom({ data: { roomId: room.id, name } }) : addRoom({ data: { officeId, name } }),
    );

  function setActive({ id, name: named }: Room, active: boolean) {
    const change = () => changeRoomActive({ data: { id, active } });
    void form.archive(
      async () => {
        const upcoming = active ? null : await getRoomUpcomingCount({ data: { id } });
        return upcoming?.ok && upcoming.count > 0
          ? { ok: true as const, count: upcoming.count }
          : { ...(await change()), count: 0 };
      },
      async ({ count }) => {
        if (count === 0) {
          await form.done();
          return;
        }
        ask({
          title: `¿Archivar ${named}?`,
          description: upcomingAppointmentsNotice(count),
          confirmLabel: "Archivar",
          onConfirm: async () => {
            let isArchived = false;
            await form.archive(change, () => {
              isArchived = true;
              return form.done();
            });
            // Once archived it stays as it is while the dialog closes.
            if (!isArchived) {
              drop();
            }
          },
        });
      },
    );
  }

  return (
    <DialogQuestion question={question} onCancel={drop}>
      <DialogHeader
        title={<RecordTitle record={room} ending="o" createLabel="Nuevo consultorio" />}
      />
      <SaveForm
        problems={form.problems}
        isSaving={form.isSaving}
        isBusy={form.isArchiving}
        submitLabel={room ? "Guardar cambios" : "Crear consultorio"}
        onSubmit={submit}
        onCancel={form.cancel}
        aside={
          room && (
            <ArchiveButton
              active={room.active}
              pending={form.isArchiving}
              disabled={form.isSaving}
              onChange={(active) => setActive(room, active)}
            />
          )
        }
      >
        <Field label="Nombre" problem={form.problems.get("name")}>
          <Input value={name} onValueChange={setName} autoComplete="off" />
        </Field>
      </SaveForm>
    </DialogQuestion>
  );
}
