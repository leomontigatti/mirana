import { createFileRoute } from "@tanstack/react-router";

import { MissingRecord } from "#/components/ui/page-notice.tsx";
import { getMember } from "#/server/staff.functions.ts";

import { MemberPage } from "#/routes/_app/personal/-member-page.tsx";
import { NoStaffAccess } from "#/routes/_app/personal/-no-access.tsx";
import { shownStaff } from "#/routes/_app/personal/-refusals.ts";

export const Route = createFileRoute("/_app/personal/$memberId")({
  head: () => ({ meta: [{ title: "Personal · mirana" }] }),
  staticData: { hasOwnTopBar: true },
  loader: async ({ params }) =>
    shownStaff(await getMember({ data: { memberId: params.memberId } })),
  component: Member,
});

function Member() {
  const { viewer } = Route.useRouteContext();
  const result = Route.useLoaderData();
  if (result.ok) {
    const { member } = result;
    // Another one starts anew, with no dialog left open.
    return (
      <MemberPage key={member.memberId} member={member} isOwn={member.memberId === viewer.userId} />
    );
  }
  return result.reason === "forbidden" ? (
    <NoStaffAccess />
  ) : (
    <MissingRecord
      title="No encontramos a esta persona"
      list={{ label: "Personal", to: "/personal" }}
    />
  );
}
