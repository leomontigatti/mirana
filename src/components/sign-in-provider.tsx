import { createContext, useContext } from "react";
import type { ReactNode } from "react";

import { signOutOfBetterAuth, signOutOfDev } from "#/server/sign-in.functions.ts";

// The sign-in the Worker serves (`src/server/caller.ts`): Better Auth's or the
// dev sign-in. Every page sits under this provider.

export type SignInConfig = { mode: "betterAuth" } | { mode: "dev" };

async function signOutOfSession() {
  await signOutOfBetterAuth();
}

const SignOutContext = createContext<() => Promise<void>>(async () => {
  await signOutOfDev();
});

/** Ends the signed-in member's session: Better Auth's or the dev sign-in's. */
export function useSignOut() {
  return useContext(SignOutContext);
}

export function SignInProvider(props: { config: SignInConfig; children: ReactNode }) {
  if (props.config.mode === "dev") {
    return props.children;
  }
  return <SignOutContext value={signOutOfSession}>{props.children}</SignOutContext>;
}
