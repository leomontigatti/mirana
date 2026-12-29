import { createFileRoute, redirect } from "@tanstack/react-router";
import { useState } from "react";
import * as z from "zod";

import { HydrationMark } from "#/components/hydration-mark.tsx";
import { SaveForm } from "#/components/save-form.tsx";
import { CardPage } from "#/components/ui/card-page.tsx";
import { Field } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { PasswordInput } from "#/components/ui/password-input.tsx";
import { Select } from "#/components/ui/select.tsx";
import { useSave } from "#/hooks/use-save.ts";
import { requiredText } from "#/lib/form-text.ts";
import { signInWithPassword } from "#/lib/password-sign-in.ts";
import { returnPath } from "#/lib/return-path.ts";
import { signInArrival } from "#/lib/sign-in-arrival.ts";
import { rolesLabel } from "#/lib/staff.ts";
import { startNewSession } from "#/lib/session-change.ts";
import { getViewer } from "#/server/account.functions.ts";
import { getSignIn, signInAsDevMember } from "#/server/sign-in.functions.ts";

/**
 * `volver` is the page asked for before signing in, which signing in lands on:
 * a path of this app only (`returnPath`), so a link cannot send the member elsewhere.
 */
const searchSchema = z.object({
  volver: z.string().transform(returnPath).optional().catch(undefined),
});

export const Route = createFileRoute("/ingresar")({
  head: () => ({ meta: [{ title: "Ingresar · mirana" }] }),
  validateSearch: searchSchema,
  // The page renders only once the server answered that no member is signed
  // in, so the email and password form signs in afresh. A failed check is an
  // error to retry, never "no access".
  beforeLoad: async ({ search }) => {
    const arrival = signInArrival(await getViewer());
    if (arrival === "signedIn") {
      throw redirect({ href: search.volver ?? "/" });
    }
    if (arrival === "failed") {
      throw new Error("The server could not say who is signed in");
    }
  },
  loader: () => getSignIn(),
  component: SignIn,
});

function SignIn() {
  const signIn = Route.useLoaderData();
  const returnTo = Route.useSearch().volver ?? "/";
  return (
    <>
      <CardPage title="Ingresar a mirana">
        {signIn.mode === "dev" ? (
          <DevSignIn members={signIn.members} returnTo={returnTo} />
        ) : (
          <PasswordSignIn returnTo={returnTo} />
        )}
      </CardPage>
      <HydrationMark />
    </>
  );
}

const failedTitle = "No pudimos iniciar sesión";

const textOf = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

/** Email and password, with Better Auth (`src/lib/password-sign-in.ts`). */
function PasswordSignIn(props: { returnTo: string }) {
  const { problems, setProblems, isSaving, save } = useSave("sign-in", {
    missingCredentials: { text: "Ingresá tu correo y tu contraseña." },
    wrongCredentials: { text: "El correo o la contraseña no son correctos." },
    deactivated: { text: "Tu cuenta está archivada. Hablá con un administrador." },
    throttled: { text: "Demasiados intentos. Esperá un minuto y probá de nuevo." },
  });

  // Read from the form: a password manager can fill the boxes before the page hears it.
  function submit(form: FormData) {
    const credentials = { email: textOf(form, "email"), password: textOf(form, "password") };
    const empty = Object.entries(credentials).filter(([, value]) => value.trim() === "");
    if (empty.length > 0) {
      setProblems(new Map(empty.map(([name]) => [name, requiredText])));
      return;
    }
    void save(
      () => signInWithPassword(credentials),
      () => startNewSession(props.returnTo),
    );
  }

  return (
    <SaveForm
      problems={problems}
      failedTitle={failedTitle}
      isSaving={isSaving}
      submitLabel="Ingresar"
      onSubmit={submit}
    >
      <Field label="Correo electrónico" problem={problems.get("email")}>
        <Input name="email" type="email" autoComplete="username" />
      </Field>
      <Field label="Contraseña" problem={problems.get("password")}>
        <PasswordInput name="password" autoComplete="current-password" />
      </Field>
    </SaveForm>
  );
}

/**
 * The dev sign-in, with no Better Auth secret (a fresh clone, the browser suite): pick
 * one of the dev organization's members, no password.
 */
function DevSignIn(props: {
  members: readonly { userId: string; name: string; roles: Parameters<typeof rolesLabel>[0] }[];
  returnTo: string;
}) {
  const [userId, setUserId] = useState(props.members[0]?.userId ?? "");
  const { problems, isSaving, save } = useSave("dev-sign-in", {
    notDevMode: { text: "Este servidor no usa el ingreso de desarrollo." },
    unknownMember: { text: "Esa persona ya no está activa." },
  });

  return (
    <SaveForm
      problems={problems}
      failedTitle={failedTitle}
      isSaving={isSaving}
      submitLabel="Ingresar"
      onSubmit={() =>
        void save(
          () => signInAsDevMember({ data: { userId } }),
          () => startNewSession(props.returnTo),
        )
      }
    >
      <Field label="Miembro">
        <Select
          value={userId}
          onValueChange={setUserId}
          options={props.members.map((member) => ({
            value: member.userId,
            label: `${member.name} (${rolesLabel(member.roles)})`,
          }))}
        />
      </Field>
    </SaveForm>
  );
}
