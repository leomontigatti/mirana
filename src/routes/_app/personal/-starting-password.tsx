import * as z from "zod";

import { useAppForm } from "#/components/app-form.tsx";
import { FormDialog, useFormDialog } from "#/components/form-dialog.tsx";
import { fieldProblems, messageIn } from "#/components/form-problems.ts";
import { toast } from "#/components/ui/toast.tsx";
import { resetStartingPassword } from "#/server/staff.functions.ts";

import {
  passwordCharactersMessage,
  startingPasswordField,
  useAction,
} from "#/routes/_app/personal/-shared.tsx";

const fieldsSchema = z.object({ password: startingPasswordField });

const fieldMessages: Record<keyof z.input<typeof fieldsSchema>, string> = {
  password: passwordCharactersMessage,
};

/**
 * `Asignar contraseña inicial`, from a member's `Acciones`: a dialog with the
 * one field, its refusal under it, which closes on a save and says so in a toast.
 */
export function useStartingPasswordDialog(member: { memberId: string; name: string }) {
  const dialog = useFormDialog();
  const action = useAction();
  const form = useAppForm({
    defaultValues: { password: "" },
    onSubmit: async ({ value, formApi }) => {
      const fields = fieldsSchema.safeParse(value, { reportInput: true });
      if (!fields.success) {
        dialog.showProblems(fieldProblems(fields.error.issues, messageIn(fieldMessages)));
        return;
      }
      const done = await action.run(() =>
        resetStartingPassword({ data: { memberId: member.memberId, ...fields.data } }),
      );
      if (done) {
        formApi.reset();
        dialog.hide();
        toast.add({
          title: "Contraseña asignada",
          description: "La persona tiene que cambiarla la próxima vez que ingrese.",
          type: "success",
        });
      }
    },
  });

  return {
    open: () => dialog.show(),
    dialog: (
      <FormDialog
        dialog={dialog}
        form={form}
        action={action}
        title="Asignar contraseña inicial"
        description={`Reemplaza la contraseña actual de ${member.name}. La usa para ingresar y la cambia al entrar.`}
        submitLabel="Asignar"
      >
        <form.AppField name="password">
          {(field) => (
            <field.PasswordField
              label="Contraseña inicial nueva"
              autoComplete="new-password"
              required
            />
          )}
        </form.AppField>
      </FormDialog>
    ),
  };
}
