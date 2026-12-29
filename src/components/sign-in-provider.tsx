import { useRouter } from "@tanstack/react-router";
import { createContext, useContext } from "react";
import type { ReactNode } from "react";

import { serverAnswer, shownPath } from "#/components/save-failure.ts";
import { startNewSession } from "#/lib/session-change.ts";
import { signOutOfBetterAuth, signOutOfDev } from "#/server/sign-in.functions.ts";

// The sign-in the Worker serves (`src/server/caller.ts`): Better Auth's or the
// dev sign-in. Every page sits under this provider.

export type SignInConfig = { mode: "betterAuth" } | { mode: "dev" };

async function signOutOfSession() {
  await signOutOfBetterAuth();
}

async function signOutOfDevSession() {
  await signOutOfDev();
}

const SignOutContext = createContext<() => Promise<void>>(signOutOfSession);

/** Ends the signed-in member's session, Better Auth's or the dev sign-in's, or says in a toast that it could not. */
export function useSignOut() {
  const router = useRouter();
  const endSession = useContext(SignOutContext);
  return async () => {
    const ended = await serverAnswer("sign-out", shownPath(router), async () => {
      await endSession();
      return true;
    });
    if (ended) {
      startNewSession("/ingresar");
    }
  };
}

/** `config` is missing only around the error of an app that could not read it. */
export function SignInProvider(props: { config: SignInConfig | undefined; children: ReactNode }) {
  const endSession = props.config?.mode === "dev" ? signOutOfDevSession : signOutOfSession;
  return <SignOutContext value={endSession}>{props.children}</SignOutContext>;
}
