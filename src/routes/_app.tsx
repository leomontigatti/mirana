import { useSuspenseQuery } from "@tanstack/react-query";
import { Outlet, createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { useState } from "react";

import { isWhatsappPath, passwordChangePath } from "#/components/app-nav.ts";
import { AppBreadcrumbs } from "#/components/app-breadcrumbs.tsx";
import { AppSidebar } from "#/components/app-sidebar.tsx";
import { HydrationMark } from "#/components/hydration-mark.tsx";
import { NavigationProgress } from "#/components/navigation-progress.tsx";
import { toRescheduleCountQuery, unreadNotificationCountQuery } from "#/components/live-queries.ts";
import { serverAnswer, shownPath } from "#/components/save-failure.ts";
import { TopBarSlotsContext } from "#/components/page-header.tsx";
import { useSignOut } from "#/components/sign-in-provider.tsx";
import { Separator } from "#/components/ui/separator.tsx";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "#/components/ui/sidebar.tsx";
import { TooltipProvider } from "#/components/ui/tooltip.tsx";
import { useLiveUpdates } from "#/hooks/use-live-updates.ts";
import { useSessionGuard } from "#/hooks/use-session-guard.ts";
import { startNewSession } from "#/lib/session-change.ts";
import { sidebarStartsOpen } from "#/lib/sidebar-state.ts";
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
  // The menu's counts of appointments to reschedule and of unread notifications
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
      context.queryClient.ensureQueryData(unreadNotificationCountQuery(context.viewer)),
    ]);
    return { sidebarOpen: sidebarStartsOpen() };
  },
  // A signed-in page holds the viewer's data, patients' included: the browser
  // keeps no copy, so Back after a sign-out cannot show it to the next person.
  headers: () => ({ "Cache-Control": "no-store" }),
  component: AppShell,
});

function AppShell() {
  const { viewer, whatsappOn } = Route.useRouteContext();
  const { sidebarOpen } = Route.useLoaderData();
  const toReschedule = useSuspenseQuery(toRescheduleCountQuery(viewer));
  const unread = useSuspenseQuery(unreadNotificationCountQuery(viewer));
  const router = useRouter();
  const endSession = useSignOut();
  const [statusSlot, setStatusSlot] = useState<HTMLElement | null>(null);
  const [actionsSlot, setActionsSlot] = useState<HTMLElement | null>(null);

  useSessionGuard(viewer.userId);
  useLiveUpdates();

  async function signOut() {
    const signedOut = await serverAnswer("sign-out", shownPath(router), async () => {
      await endSession();
      return { ok: true as const };
    });
    if (signedOut !== null) {
      startNewSession("/ingresar");
    }
  }

  return (
    <TooltipProvider>
      <HydrationMark />
      <NavigationProgress />
      <SidebarProvider defaultOpen={sidebarOpen}>
        <AppSidebar
          viewer={viewer}
          counts={{ toReschedule: toReschedule.data }}
          whatsappOn={whatsappOn}
          unreadNotifications={whatsappOn ? unread.data : null}
          onSignOut={() => void signOut()}
        />
        <SidebarInset className="min-w-0">
          <header className="flex min-h-12 flex-wrap items-center gap-2 border-b px-4 py-2">
            <SidebarTrigger />
            <Separator
              orientation="vertical"
              className="data-vertical:h-4 data-vertical:self-auto"
            />
            <AppBreadcrumbs />
            <div ref={setStatusSlot} className="flex flex-wrap items-center gap-2 empty:hidden" />
            <div
              ref={setActionsSlot}
              data-slot="top-bar-actions"
              className="ml-auto flex flex-wrap items-center gap-2 empty:hidden"
            />
          </header>
          <TopBarSlotsContext.Provider value={{ status: statusSlot, actions: actionsSlot }}>
            <div className="flex flex-1 flex-col p-6 *:has-data-[slot=empty]:flex-1">
              <Outlet />
            </div>
          </TopBarSlotsContext.Provider>
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  );
}
