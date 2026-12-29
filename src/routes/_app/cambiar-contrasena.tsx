import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useState } from "react";

import { SaveForm } from "#/components/save-form.tsx";
import { Alert, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Card, CardContent } from "#/components/ui/card.tsx";
import { Field } from "#/components/ui/field.tsx";
import { PasswordInput } from "#/components/ui/password-input.tsx";
import { TopBar } from "#/components/ui/top-bar.tsx";
import { useRefresh } from "#/hooks/use-refresh.ts";
import { useSave } from "#/hooks/use-save.ts";
import { requiredText } from "#/lib/form-text.ts";
import { liveReconnectEvent } from "#/lib/live-updates.ts";
import {
  newPasswordProblem,
  passwordCharactersText,
  passwordHint,
  passwordLengthText,
} from "#/lib/password-change.ts";
import { changePassword } from "#/server/account.functions.ts";

export const Route = createFileRoute("/_app/cambiar-contrasena")({
  head: () => ({ meta: [{ title: "Cambiar contraseña · mirana" }] }),
  staticData: { hasOwnTopBar: true },
  component: ChangePassword,
});

const samePassword = "Es la misma que la actual.";

function repeatedProblem(values: { next: string; repeated: string }) {
  if (values.repeated === "") {
    return requiredText;
  }
  return values.repeated === values.next ? undefined : "Las contraseñas no coinciden.";
}

function ChangePassword() {
  const { viewer } = Route.useRouteContext();
  const router = useRouter();
  const refresh = useRefresh();
  const [values, setValues] = useState({ current: "", next: "", repeated: "" });
  const { problems, setProblems, isSaving, save } = useSave("password-change", {
    unauthenticated: { text: "Tu sesión terminó. Ingresá de nuevo." },
    forbidden: { text: "No tenés permiso para hacer esto." },
    mustChangePassword: { text: "Elegí una contraseña nueva para continuar." },
    invalidInput: { text: "Revisá los datos." },
    wrongPassword: { field: "current", text: "No es la contraseña actual." },
    passwordTooShort: { field: "next", text: passwordLengthText.short },
    passwordTooLong: { field: "next", text: passwordLengthText.long },
    passwordCharacters: { field: "next", text: passwordCharactersText },
    passwordRejected: { field: "next", text: "Es demasiado común." },
    samePassword: { field: "next", text: samePassword },
  });

  function submit() {
    const wrong = Object.entries({
      current: values.current === "" ? requiredText : undefined,
      next:
        newPasswordProblem(values.next) ??
        (values.next === values.current ? samePassword : undefined),
      repeated: repeatedProblem(values),
    }).flatMap(([key, problem]) => (problem ? [[key, problem] as const] : []));
    if (wrong.length > 0) {
      setProblems(new Map(wrong));
      return;
    }
    const data = { currentPassword: values.current, newPassword: values.next };
    void save(
      () => changePassword({ data }),
      async (_, isHere) => {
        await refresh();
        window.dispatchEvent(new Event(liveReconnectEvent));
        if (isHere()) {
          await router.navigate({ to: "/" });
        }
      },
    );
  }

  const password = (key: keyof typeof values) => ({
    value: values[key],
    onValueChange: (value: string) => setValues((held) => ({ ...held, [key]: value })),
  });
  return (
    <>
      <TopBar title="Cambiar contraseña" />
      <div className="mx-auto flex w-full max-w-sm flex-col gap-4 p-4 sm:py-10">
        {viewer.mustChangePassword && (
          <Alert variant="info" role="status">
            <AlertTitle>Elegí tu contraseña</AlertTitle>
            <AlertDescription>
              Reemplaza la inicial que te dieron. Después seguís a mirana.
            </AlertDescription>
          </Alert>
        )}
        <Card>
          <CardContent>
            <SaveForm
              problems={problems}
              isSaving={isSaving}
              submitLabel="Cambiar contraseña"
              onSubmit={submit}
            >
              <Field label="Contraseña actual" problem={problems.get("current")}>
                <PasswordInput {...password("current")} autoComplete="current-password" />
              </Field>
              <Field label="Contraseña nueva" hint={passwordHint} problem={problems.get("next")}>
                <PasswordInput {...password("next")} autoComplete="new-password" />
              </Field>
              <Field label="Repetí la contraseña nueva" problem={problems.get("repeated")}>
                <PasswordInput {...password("repeated")} autoComplete="new-password" />
              </Field>
            </SaveForm>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
