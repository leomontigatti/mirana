import { Link, useRouterState } from "@tanstack/react-router";
import { ChevronRightIcon } from "lucide-react";
import { useRef, useState } from "react";

import { isCurrentPath, isOpenOn, navFor } from "#/components/app-nav.ts";
import type { NavCounts } from "#/components/app-nav.ts";
import { Badge } from "#/components/ui/badge.tsx";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "#/components/ui/collapsible.tsx";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from "#/components/ui/sidebar.tsx";
import { UserMenu } from "#/components/user-menu.tsx";
import type { Role } from "#/lib/access.ts";

interface Viewer {
  name: string;
  email: string;
  organizationName: string;
  roles: readonly Role[];
}

type NavItem = ReturnType<typeof navFor>[number]["items"][number];
type NavFolderItem = Extract<NavItem, { entries: unknown }>;

function NavMenu(props: { roles: readonly Role[]; counts: NavCounts; whatsappOn: boolean }) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const { setOpenMobile } = useSidebar();

  return navFor(props.roles, props.counts, { whatsappOn: props.whatsappOn }).map((group) => (
    <SidebarGroup key={group.label}>
      <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          {group.items.map((item) =>
            "entries" in item ? (
              <NavFolder key={item.label} folder={item} pathname={pathname} />
            ) : (
              <SidebarMenuItem key={item.to}>
                <SidebarMenuButton
                  isActive={isCurrentPath(pathname, item.to)}
                  tooltip={item.count > 0 ? `${item.label} (${item.count})` : item.label}
                  render={<Link to={item.to} onClick={() => setOpenMobile(false)} />}
                >
                  <item.icon />
                  <span>{item.label}</span>
                </SidebarMenuButton>
                {item.count > 0 && (
                  <SidebarMenuBadge key={item.count}>
                    <Badge variant="destructive">{item.count}</Badge>
                  </SidebarMenuBadge>
                )}
              </SidebarMenuItem>
            ),
          )}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  ));
}

/** A link that opens its entries rather than a page: open while the page is one of them. */
function NavFolder(props: { folder: NavFolderItem; pathname: string }) {
  const { folder, pathname } = props;
  const { state, isMobile, setOpen: setSidebarOpen, setOpenMobile } = useSidebar();
  const current = isOpenOn(pathname, folder);
  const [open, setOpen] = useState(current);
  const item = useRef<HTMLLIElement>(null);
  const opened = useRef(open);
  const [wasCurrent, setWasCurrent] = useState(current);
  if (current !== wasCurrent) {
    setWasCurrent(current);
    if (current) {
      setOpen(true);
    }
  }
  // On a phone the menu is a sheet, shown whole: the desktop's collapsed state does not apply.
  const collapsed = state === "collapsed" && !isMobile;

  return (
    <Collapsible
      open={open}
      // Collapsed, its entries are hidden whatever it says: a click shows them, never hides them.
      onOpenChange={(next) => {
        opened.current = collapsed || next;
        setOpen(opened.current);
        // Opened near the bottom, or shown by a click on the collapsed menu, its entries could sit
        // below the fold: once the sidebar has settled, the list jumps to them, with no smooth
        // scroll to move under reduced motion, unless a second click closed it meanwhile.
        if (opened.current) {
          requestAnimationFrame(() => {
            const sidebar =
              item.current?.closest('[data-slot="sidebar"]') ??
              item.current?.closest('[data-sidebar="content"]');
            const moving = sidebar?.getAnimations({ subtree: true }) ?? [];
            void Promise.allSettled(moving.map((animation) => animation.finished)).then(
              () => opened.current && item.current?.scrollIntoView({ block: "nearest" }),
            );
          });
        }
      }}
      render={<SidebarMenuItem ref={item} />}
    >
      <CollapsibleTrigger
        render={
          <SidebarMenuButton
            isActive={collapsed && current}
            tooltip={folder.label}
            // With only icons showing, its entries would stay hidden: show the menu whole.
            onClick={() => collapsed && setSidebarOpen(true)}
          />
        }
      >
        <folder.icon />
        <span>{folder.label}</span>
        <ChevronRightIcon
          className={
            open ? "ml-auto rotate-90 transition-transform" : "ml-auto transition-transform"
          }
          aria-hidden
        />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <SidebarMenuSub>
          {folder.entries.map((entry) => (
            <SidebarMenuSubItem key={entry.to}>
              <SidebarMenuSubButton
                isActive={isCurrentPath(pathname, entry.to)}
                render={<Link to={entry.to} onClick={() => setOpenMobile(false)} />}
              >
                <span>{entry.label}</span>
              </SidebarMenuSubButton>
            </SidebarMenuSubItem>
          ))}
        </SidebarMenuSub>
      </CollapsibleContent>
    </Collapsible>
  );
}

/** The app's menu: the organization, which opens the member's account, and the links by group. */
export function AppSidebar(props: {
  viewer: Viewer;
  counts: NavCounts;
  /** Whether the deployment has WhatsApp on: off, no WhatsApp link shows. */
  whatsappOn: boolean;
  /** The unread notifications, `null` with WhatsApp off, when they do not show. */
  unreadNotifications: number | null;
  onSignOut: () => void;
}) {
  return (
    <Sidebar collapsible="icon" variant="inset">
      <SidebarHeader>
        <UserMenu
          viewer={props.viewer}
          unreadNotifications={props.unreadNotifications}
          onSignOut={props.onSignOut}
        />
      </SidebarHeader>
      <SidebarContent>
        <NavMenu roles={props.viewer.roles} counts={props.counts} whatsappOn={props.whatsappOn} />
      </SidebarContent>
    </Sidebar>
  );
}
