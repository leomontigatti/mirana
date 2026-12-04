import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";

import { passwordChangeSchema } from "#/lib/password-change.ts";

import { endOtherSessions } from "#/server/auth.ts";
import {
  currentAuthMode,
  forwardCookies,
  withOrganization,
  workerEnv,
} from "#/server/with-organization.ts";

// Both serve a member who must still replace the starting password: the shell
// has to load to show them the form that clears it.

/** Who is signed in, from the organization's object, with their starting-password hold. */
export const getViewer = createServerFn({ method: "GET" }).handler(() =>
  withOrganization((organization, caller) => organization.viewer(caller)),
);

/** Replaces the member's own password, and ends their other Better Auth sessions. */
export const changePassword = createServerFn({ method: "POST" })
  .validator(passwordChangeSchema)
  .handler(async ({ data }) => {
    const changed = await withOrganization((organization, caller) =>
      organization.changePassword(caller, data),
    );
    if (changed.ok && currentAuthMode() === "betterAuth") {
      await endOtherSessions(workerEnv, getRequest(), forwardCookies);
    }
    return changed;
  });
