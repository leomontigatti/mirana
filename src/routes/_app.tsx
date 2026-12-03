import { Outlet, createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { useState } from "react";

import { passwordChangePath } from "#/components/app-nav.ts";
import { AppBreadcrumbs } from "#/components/app-breadcrumbs.tsx";
import { AppSidebar } from "#/components/app-sidebar.tsx";
import { NavigationProgress } from "#/components/navigation-progress.tsx";
import { serverAnswer, shownPath } from "#/components/save-failure.ts";
import { TopBarSlotsContext } from "#/components/page-header.tsx";
import { useSignOut } from "#/components/sign-in-provider.tsx";
import { Separator } from "#/components/ui/separator.tsx";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "#/components/ui/sidebar.tsx";
import { TooltipProvider } from "#/components/ui/tooltip.tsx";
import { useSessionGuard } from "#/hooks/use-session-guard.ts";
import { startNewSession } from "#/lib/session-change.ts";
import { sidebarStartsOpen } from "#/lib/sidebar-state.ts";
import { getViewer } from "#/server/account.functions.ts";
import { getToRescheduleCount } from "#/server/appointments.functions.ts";
import { getUnreadNotificationCount } from "#/server/notifications.functions.ts";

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
    return { viewer: result.viewer };
  },
  // Reloaded on every navigation and after every change a screen makes, so
  // the menu's counts of appointments to reschedule and of unread
  // notifications stay current. A preload is not a navigation, so hovering a
  // link does not count them.
  shouldReload: ({ preload }) => !preload,
  loader: async () => {
    const [toReschedule, unread] = await Promise.all([
      getToRescheduleCount(),
      getUnreadNotificationCount(),
    ]);
    return {
      counts: {
        toReschedule: toReschedule.ok ? toReschedule.count : null,
        unreadNotifications: unread.ok ? unread.count : 0,
      },
      sidebarOpen: sidebarStartsOpen(),
    };
  },
  // A signed-in page holds the viewer's data, patients' included: the browser
  // keeps no copy, so Back after a sign-out cannot show it to the next person.
  headers: () => ({ "Cache-Control": "no-store" }),
  component: AppShell,
});

function AppShell() {
  const { viewer } = Route.useRouteContext();
  const { counts, sidebarOpen } = Route.useLoaderData();
  const router = useRouter();
  const endSession = useSignOut();
  const [statusSlot, setStatusSlot] = useState<HTMLElement | null>(null);
  const [actionsSlot, setActionsSlot] = useState<HTMLElement | null>(null);

  useSessionGuard(viewer.userId);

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
      <NavigationProgress />
      <SidebarProvider defaultOpen={sidebarOpen}>
        <AppSidebar
          viewer={viewer}
          counts={{ toReschedule: counts.toReschedule }}
          unreadNotifications={counts.unreadNotifications}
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
            <div ref={setStatusSlot} className="flex items-center gap-2 empty:hidden" />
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
