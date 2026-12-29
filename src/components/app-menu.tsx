import { Link } from "@tanstack/react-router";
import { HouseHeartIcon, KeyRoundIcon, BellIcon } from "lucide-react";

import { navFor, notificationsPath, passwordChangePath } from "#/components/app-nav.ts";
import type { NavCounts } from "#/components/app-nav.ts";
import { useSignOut } from "#/components/sign-in-provider.tsx";
import { AccountMenu } from "#/components/ui/account-menu.tsx";
import { Badge } from "#/components/ui/badge.tsx";
import { DropdownMenuItem } from "#/components/ui/dropdown-menu.tsx";
import { MainMenu } from "#/components/ui/sidebar.tsx";
import type { Role } from "#/lib/access.ts";

// What the app's frame shows: the member's account and the pages.

export function MemberMenu({
  viewer,
  unreadNotifications,
}: {
  viewer: { name: string; email: string; organizationName: string };
  /** `null` leaves the notifications out: with WhatsApp off, every kind of them is. */
  unreadNotifications: number | null;
}) {
  const signOut = useSignOut();
  const unread = unreadNotifications ?? 0;
  return (
    <AccountMenu
      organization={viewer.organizationName}
      icon={HouseHeartIcon}
      member={viewer}
      news={unread > 0 ? `${unread} sin leer` : undefined}
      onSignOut={() => void signOut()}
    >
      {unreadNotifications !== null && (
        <DropdownMenuItem value="notifications" render={<Link to={notificationsPath} />}>
          <BellIcon aria-hidden="true" />
          Notificaciones
          {unread > 0 && (
            <Badge variant="destructive" className="ml-auto">
              {unread}
            </Badge>
          )}
        </DropdownMenuItem>
      )}
      <DropdownMenuItem value="password" render={<Link to={passwordChangePath} />}>
        <KeyRoundIcon aria-hidden="true" />
        Cambiar contraseña
      </DropdownMenuItem>
    </AccountMenu>
  );
}

export const AppMenu = (props: {
  roles: readonly Role[];
  counts: NavCounts;
  /** Whether the deployment has WhatsApp on: off, no WhatsApp link shows. */
  whatsappOn: boolean;
}) => <MainMenu groups={navFor(props.roles, props.counts, props)} />;
