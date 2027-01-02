import { useSuspenseQuery } from "@tanstack/react-query";
import { Outlet, createFileRoute, redirect } from "@tanstack/react-router";
import { useState } from "react";

import { isWhatsappPath, passwordChangePath } from "#/components/app-nav.ts";
import { AppMenu, MemberMenu } from "#/components/app-menu.tsx";
import { AppTopBar, useHasOwnTopBar } from "#/components/app-top-bar.tsx";
import { HydrationMark } from "#/components/hydration-mark.tsx";
import {
  toRescheduleCountQuery,
  unreadConversationCountQuery,
  unreadNotificationCountQuery,
} from "#/components/live-queries.ts";
import { TopBarSlotsContext } from "#/components/page-header.tsx";
import { AppFrame } from "#/components/ui/sidebar.tsx";
import { TooltipProvider } from "#/components/shadcn/tooltip.tsx";
import { useLiveUpdates } from "#/hooks/use-live-updates.ts";
import { useSessionGuard } from "#/hooks/use-session-guard.ts";
import { sidebarStartsFolded } from "#/lib/sidebar-state.ts";
import { getViewer } from "#/server/account.functions.ts";

// Every signed-in screen sits under this layout. A member who must still
// replace the starting password is held on the change-password screen.
export const Route = createFileRoute("/_app")({
  beforeLoad: async ({ location }) => {
    const result = await getViewer();
    if (!result.ok) {
      // Signing in lands back on the page asked for.
      throw redirect({
        to: "/ingresar",
        search: { volver: location.href === "/" ? undefined : location.href },
      });
    }
    if (result.viewer.mustChangePassword && location.pathname !== passwordChangePath) {
      throw redirect({ to: passwordChangePath });
    }
    // With WhatsApp off (`src/lib/whatsapp-switch.ts`) its screens open on the calendar instead.
    if (!result.whatsappOn && isWhatsappPath(location.pathname)) {
      throw redirect({ to: "/agenda" });
    }
    return { viewer: result.viewer, whatsappOn: result.whatsappOn };
  },
  // The menu's counts of appointments to reschedule, of unread conversations and of unread notifications
  // are live queries (docs/adr/0016-live-updates-by-signal.md): the first render is served
  // from the loader as before, and a signal or a save reads them again, so a
  // reload of the page's loaders waits on neither.
  shouldReload: ({ preload }) => !preload,
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData({
        ...toRescheduleCountQuery(context.viewer),
        revalidateIfStale: true,
      }),
      context.queryClient.ensureQueryData(unreadConversationCountQuery(context.viewer)),
      context.queryClient.ensureQueryData(unreadNotificationCountQuery(context.viewer)),
    ]);
    return { startsFolded: sidebarStartsFolded() };
  },
  // A signed-in page holds the viewer's data, patients' included: the browser
  // keeps no copy, so Back after a sign-out cannot show it to the next person.
  headers: () => ({ "Cache-Control": "no-store" }),
  component: AppShell,
});

function AppShell() {
  const { viewer, whatsappOn } = Route.useRouteContext();
  const { startsFolded } = Route.useLoaderData();
  const toReschedule = useSuspenseQuery(toRescheduleCountQuery(viewer));
  const conversations = useSuspenseQuery(unreadConversationCountQuery(viewer));
  const unread = useSuspenseQuery(unreadNotificationCountQuery(viewer));
  const [status, setStatus] = useState<HTMLElement | null>(null);
  const [actions, setActions] = useState<HTMLElement | null>(null);

  const hasOwnTopBar = useHasOwnTopBar();

  useSessionGuard(viewer.userId);
  useLiveUpdates();

  return (
    // The old kit's tooltips read this one; the shared ones need none.
    <TooltipProvider>
      <AppFrame
        startsFolded={startsFolded}
        header={
          <MemberMenu viewer={viewer} unreadNotifications={whatsappOn ? unread.data : null} />
        }
        menu={
          <AppMenu
            roles={viewer.roles}
            counts={{ toReschedule: toReschedule.data, unreadConversations: conversations.data }}
            whatsappOn={whatsappOn}
          />
        }
      >
        <TopBarSlotsContext value={{ status, actions, setStatus, setActions }}>
          {hasOwnTopBar ? (
            <Outlet />
          ) : (
            <>
              <AppTopBar />
              <div className="flex flex-1 flex-col p-6 *:has-data-[slot=empty]:flex-1">
                <Outlet />
              </div>
            </>
          )}
        </TopBarSlotsContext>
      </AppFrame>
      <HydrationMark />
    </TooltipProvider>
  );
}
