import { useState } from "react";

import { ArchiveButton, RecordTitle } from "#/components/archived.tsx";
import { DialogQuestion } from "#/components/dialog-question.tsx";
import { schemaProblems } from "#/components/form-problems.ts";
import { SaveForm } from "#/components/save-form.tsx";
import { Dialog, DialogContent, DialogHeader } from "#/components/ui/dialog.tsx";
import { Field } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { useArchivableForm } from "#/hooks/use-archivable-form.ts";
import { changedMeanwhile } from "#/lib/changed-meanwhile.ts";
import { roomInputSchema } from "#/lib/offices.ts";
import type { Room } from "#/organization/offices.ts";
import {
  addRoom,
  changeRoomActive,
  editRoom,
  getOfficeWithRooms,
  getRoomUpcomingCount,
} from "#/server/offices.functions.ts";

import { officeRefusals } from "#/routes/_app/consultorios/-refusals.ts";

async function saveRoom({ officeId, room }: Edited, name: string) {
  if (!room) {
    return addRoom({ data: { officeId, name } });
  }
  const now = await getOfficeWithRooms({ data: { includeInactive: true } });
  if (!now.ok) {
    return now;
  }
  return changedMeanwhile(room, now.rooms) ?? editRoom({ data: { roomId: room.id, name } });
}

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

  const submit = () =>
    form.submit(schemaProblems(roomInputSchema.pick({ name: true }), { name }), () =>
      saveRoom({ officeId, room }, name),
    );

  const setActive = ({ id, name: named }: Room, active: boolean) =>
    form.setActive({
      name: named,
      active,
      change: () => changeRoomActive({ data: { id, active } }),
      countUpcoming: () => getRoomUpcomingCount({ data: { id } }),
    });

  return (
    <DialogQuestion question={form.question} onCancel={form.drop}>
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
              onChange={(active) => void setActive(room, active)}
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
