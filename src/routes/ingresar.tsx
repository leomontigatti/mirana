import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import * as z from "zod";

import { OptionSelect } from "#/components/option-select.tsx";
import { ErrorAlert } from "#/components/admin-form.tsx";
import { HydrationMark } from "#/components/hydration-mark.tsx";
import { PasswordInput } from "#/components/password-input.tsx";
import { serverAnswer, shownPath } from "#/components/save-failure.ts";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import { Field, FieldLabel } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { useFocusProblem } from "#/hooks/use-focus-problem.ts";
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
  head: () => ({ meta: [{ title: "Ingresar · underthing" }] }),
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
    <main className="flex min-h-svh items-center justify-center p-6">
      <HydrationMark />
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>Ingresar a underthing</CardTitle>
        </CardHeader>
        <CardContent>
          {signIn.mode === "dev" ? (
            <DevSignIn members={signIn.members} returnTo={returnTo} />
          ) : (
            <PasswordSignIn returnTo={returnTo} />
          )}
        </CardContent>
      </Card>
    </main>
  );
}

const refusals = {
  missingCredentials: "Ingresá tu correo y tu contraseña.",
  wrongCredentials: "El correo o la contraseña no son correctos.",
  deactivated: "Tu cuenta está desactivada. Hablá con un administrador.",
  throttled: "Demasiados intentos. Esperá un minuto y probá de nuevo.",
};

/** Email and password, with Better Auth (`src/lib/password-sign-in.ts`). */
function PasswordSignIn(props: { returnTo: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [refused, setRefused] = useState(0);
  const [pending, setPending] = useState(false);
  const content = useRef<HTMLFormElement>(null);
  const alert = useRef<HTMLDivElement>(null);

  useFocusProblem(content, alert, [refused]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = form.get("email");
    const password = form.get("password");
    setPending(true);
    setError(null);
    const answer = await serverAnswer("sign-in", shownPath(router), () =>
      signInWithPassword({
        email: typeof email === "string" ? email : "",
        password: typeof password === "string" ? password : "",
      }),
    );
    setPending(false);
    if (!answer) {
      return;
    }
    if (!answer.ok) {
      setError(refusals[answer.reason]);
      setRefused((count) => count + 1);
      return;
    }
    startNewSession(props.returnTo);
  }

  return (
    <form
      ref={content}
      method="post"
      className="flex flex-col gap-4"
      onSubmit={handleSubmit}
      noValidate
    >
      {error && (
        <div ref={alert} tabIndex={-1} className="outline-none">
          <ErrorAlert message={error} />
        </div>
      )}
      <Field>
        <FieldLabel htmlFor="email">Correo electrónico</FieldLabel>
        <Input id="email" name="email" type="email" autoComplete="username" required />
      </Field>
      <Field>
        <FieldLabel htmlFor="password">Contraseña</FieldLabel>
        <PasswordInput id="password" name="password" autoComplete="current-password" required />
      </Field>
      <Button type="submit" disabled={pending}>
        Ingresar
      </Button>
    </form>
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
  const router = useRouter();
  const [userId, setUserId] = useState(props.members[0]?.userId ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    const answer = await serverAnswer("dev-sign-in", shownPath(router), () =>
      signInAsDevMember({ data: { userId } }),
    );
    setPending(false);
    if (!answer) {
      return;
    }
    if (!answer.ok) {
      setError("No pudimos iniciar sesión. Probá de nuevo.");
      return;
    }
    startNewSession(props.returnTo);
  }

  return (
    <form method="post" className="flex flex-col gap-4" onSubmit={handleSubmit} noValidate>
      <ErrorAlert message={error} />
      <Field>
        <FieldLabel htmlFor="member">Miembro</FieldLabel>
        <OptionSelect
          id="member"
          value={userId}
          onValueChange={setUserId}
          options={props.members.map((member) => ({
            value: member.userId,
            label: `${member.name} (${rolesLabel(member.roles)})`,
          }))}
        />
      </Field>
      <Button type="submit" disabled={pending || !userId}>
        Ingresar
      </Button>
    </form>
  );
}
