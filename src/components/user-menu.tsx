import { Link } from "@tanstack/react-router";
import {
  BellIcon,
  ChevronsUpDownIcon,
  HouseHeartIcon,
  KeyRoundIcon,
  LogOutIcon,
} from "lucide-react";

import { notificationsPath, passwordChangePath } from "#/components/app-nav.ts";
import { Avatar, AvatarBadge, AvatarFallback } from "#/components/ui/avatar.tsx";
import { Badge } from "#/components/ui/badge.tsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "#/components/ui/sidebar.tsx";
import { initialsOf } from "#/lib/initials.ts";

/**
 * The organization at the top of the sidebar, with a dot while some notifications are unread, opening the signed-in member's
 * account: who they are, their notifications with how many are unread (not
 * with WhatsApp off), and the ways to change their password or sign out.
 */
export function UserMenu(props: {
  viewer: { name: string; email: string; organizationName: string };
  /** How many notifications are unread; `null` leaves the notifications out (WhatsApp off). */
  unreadNotifications: number | null;
  onSignOut: () => void;
}) {
  const { viewer, unreadNotifications } = props;
  const { isMobile, setOpenMobile } = useSidebar();
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<SidebarMenuButton size="lg" tooltip={viewer.organizationName} />}
          >
            <Avatar>
              <span className="bg-primary text-primary-foreground flex size-full items-center justify-center rounded-full">
                <HouseHeartIcon aria-hidden />
              </span>
              {unreadNotifications !== null && unreadNotifications > 0 && (
                <AvatarBadge variant="destructive" className="top-0 bottom-auto" />
              )}
            </Avatar>
            <span className="font-semibold">{viewer.organizationName}</span>
            <ChevronsUpDownIcon className="ml-auto" />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            side={isMobile ? "bottom" : "right"}
            align="start"
            className="min-w-56"
          >
            <DropdownMenuGroup>
              <DropdownMenuLabel>
                <div className="flex items-center gap-2">
                  <Avatar size="sm">
                    <AvatarFallback>{initialsOf(viewer.name)}</AvatarFallback>
                  </Avatar>
                  <div className="grid flex-1 leading-tight">
                    <span className="text-foreground truncate font-medium">{viewer.name}</span>
                    <span className="truncate text-xs">{viewer.email}</span>
                  </div>
                </div>
              </DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            {unreadNotifications !== null && (
              <DropdownMenuItem
                render={<Link to={notificationsPath} onClick={() => setOpenMobile(false)} />}
              >
                <BellIcon />
                Notificaciones
                {unreadNotifications > 0 && (
                  <Badge variant="destructive" className="ml-auto">
                    {unreadNotifications}
                  </Badge>
                )}
              </DropdownMenuItem>
            )}
            <DropdownMenuItem
              render={<Link to={passwordChangePath} onClick={() => setOpenMobile(false)} />}
            >
              <KeyRoundIcon />
              Cambiar contraseña
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={props.onSignOut}>
              <LogOutIcon />
              Cerrar sesión
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
