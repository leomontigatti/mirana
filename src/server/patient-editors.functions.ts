import { createServerFn } from "@tanstack/react-start";

import type { EditorChange } from "#/lib/patients.ts";

import { withOrganization } from "#/server/with-organization.ts";

// The object validates the input and requires the roles for each call, so
// each validator here only names the type.

export const getPatientEditors = createServerFn({ method: "GET" })
  .validator((data: { patientId: string }) => data)
  .handler(({ data }) =>
    withOrganization((organization, caller) => organization.listPatientEditors(caller, data)),
  );

export const getEditorChoices = createServerFn({ method: "GET" }).handler(() =>
  withOrganization((organization, caller) => organization.listEditorChoices(caller)),
);

export const addEditor = createServerFn({ method: "POST" })
  .validator((data: EditorChange) => data)
  .handler(({ data }) =>
    withOrganization((organization, caller) => organization.addPatientEditor(caller, data)),
  );

export const removeEditor = createServerFn({ method: "POST" })
  .validator((data: EditorChange) => data)
  .handler(({ data }) =>
    withOrganization((organization, caller) => organization.removePatientEditor(caller, data)),
  );
