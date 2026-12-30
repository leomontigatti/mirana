import { useQuery } from "@tanstack/react-query";
import { useRouteContext } from "@tanstack/react-router";

import { getEditorChoices } from "#/server/patient-editors.functions.ts";

/** Whether the viewer names a patient's first editor when registering one: an admin does. */
export const useNamesEditor = () =>
  useRouteContext({
    from: "/_app",
    select: ({ viewer }) => viewer.roles.includes("admin"),
  });

/** The active practitioners, read anew for each form or dialog that asks. */
export function useEditorChoices() {
  const { viewer } = useRouteContext({ from: "/_app" });
  const { data } = useQuery({
    queryKey: ["editorChoices", viewer.organizationId, viewer.userId],
    gcTime: 0,
    queryFn: () => getEditorChoices(),
  });
  return data?.ok ? data.practitioners : [];
}
