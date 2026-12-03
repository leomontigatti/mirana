import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import type { FormEvent } from "react";

import { ErrorAlert } from "#/components/admin-form.tsx";
import { PasswordInput } from "#/components/password-input.tsx";
import { serverAnswer, shownPath } from "#/components/save-failure.ts";
import { Button } from "#/components/ui/button.tsx";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "#/components/ui/card.tsx";
import { Field, FieldLabel } from "#/components/ui/field.tsx";
import { invalidateLiveQueries } from "#/lib/live-updates.ts";
import { hasPlainCharacters, passwordChangeSchema } from "#/lib/password-change.ts";
import { changePassword } from "#/server/account.functions.ts";

export const Route = createFileRoute("/_app/cambiar-contrasena")({
  head: () => ({ meta: [{ title: "Cambiar contraseña · underthing" }] }),
  component: ChangePassword,
});

const messages = {
  invalid: "La contraseña nueva debe tener entre 8 y 72 caracteres.",
  invalidCharacters: "Usá solo letras sin tilde ni eñe, números y signos, sin espacios.",
  mismatch: "Las contraseñas nuevas no coinciden.",
  passwordTooShort: "La contraseña nueva debe tener entre 8 y 72 caracteres.",
  passwordTooLong: "La contraseña nueva debe tener entre 8 y 72 caracteres.",
  passwordCharacters: "Usá solo letras sin tilde ni eñe, números y signos, sin espacios.",
  passwordRejected: "Esa contraseña es demasiado común o débil. Elegí otra.",
  invalidInput: "La contraseña nueva debe tener entre 8 y 72 caracteres.",
  wrongPassword: "La contraseña actual no es correcta.",
  samePassword: "La contraseña nueva tiene que ser distinta de la actual.",
  unauthenticated: "Tu sesión terminó. Ingresá de nuevo.",
  forbidden: "No tenés permiso para hacer esto.",
  mustChangePassword: "Elegí una contraseña nueva para continuar.",
};

function ChangePassword() {
  const { viewer } = Route.useRouteContext();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (form.get("newPassword") !== form.get("confirmPassword")) {
      setError(messages.mismatch);
      return;
    }
    const typed = form.get("newPassword");
    const newPassword = typeof typed === "string" ? typed : "";
    const input = passwordChangeSchema.safeParse({
      currentPassword: form.get("currentPassword"),
      newPassword: form.get("newPassword"),
    });
    if (!input.success) {
      setError(hasPlainCharacters(newPassword) ? messages.invalid : messages.invalidCharacters);
      return;
    }
    setPending(true);
    setError(null);
    const result = await serverAnswer("password-change", shownPath(router), () =>
      changePassword({ data: input.data }),
    );
    setPending(false);
    if (!result) {
      return;
    }
    if (!result.ok) {
      setError(messages[result.reason]);
      return;
    }
    await Promise.all([router.invalidate(), invalidateLiveQueries(queryClient)]);
    await router.navigate({ to: "/" });
  }

  return (
    <Card className="mx-auto w-full max-w-sm">
      <CardHeader>
        <CardTitle>Cambiar contraseña</CardTitle>
        {viewer.mustChangePassword && (
          <CardDescription>
            Elegí una contraseña nueva para reemplazar la contraseña inicial.
          </CardDescription>
        )}
      </CardHeader>
      <CardContent>
        <form method="post" className="flex flex-col gap-4" onSubmit={handleSubmit} noValidate>
          <ErrorAlert message={error} />
          <Field>
            <FieldLabel htmlFor="currentPassword">Contraseña actual</FieldLabel>
            <PasswordInput
              id="currentPassword"
              name="currentPassword"
              autoComplete="current-password"
              required
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="newPassword">Contraseña nueva</FieldLabel>
            <PasswordInput
              id="newPassword"
              name="newPassword"
              autoComplete="new-password"
              required
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="confirmPassword">Repetí la contraseña nueva</FieldLabel>
            <PasswordInput
              id="confirmPassword"
              name="confirmPassword"
              autoComplete="new-password"
              required
            />
          </Field>
          <Button type="submit" disabled={pending}>
            Guardar
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
