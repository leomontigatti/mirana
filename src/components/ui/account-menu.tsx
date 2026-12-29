import { cn } from "cn";
import { ChevronsUpDownIcon, LogOutIcon } from "lucide-react";
import type { ReactNode } from "react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuGroupLabel,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { CornerDot, MenuRow, useMenuPlace } from "#/components/ui/sidebar.tsx";
import type { MenuIcon } from "#/components/ui/sidebar.tsx";

/**
 * The organization, at the top of the menu, opening the signed-in member's account: who they are,
 * their own things (`children`, `DropdownMenuItem`s) and the way out.
 */
export function AccountMenu(props: {
  organization: string;
  icon: MenuIcon;
  member: { name: string; email: string };
  /** Something of theirs is new, such as a notification: said beside the name, with a red dot. */
  news?: string;
  onSignOut: () => void;
  children?: ReactNode;
}) {
  const { icon: Icon, member, news } = props;
  const place = useMenuPlace();
  return (
    <DropdownMenu>
      <MenuRow
        label={props.organization}
        note={news}
        className={cn(
          "h-12 font-semibold aria-expanded:bg-sidebar-accent pointer-coarse:h-12",
          place === "folded" && "h-8 p-0 pointer-coarse:h-8",
        )}
        render={<DropdownMenuTrigger />}
        aside={
          <>
            {news !== undefined && <span className="sr-only">{news}</span>}
            <ChevronsUpDownIcon aria-hidden="true" />
          </>
        }
      >
        <span className="relative flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
          <Icon aria-hidden="true" />
          {news !== undefined && <CornerDot className="top-0 right-0 bg-destructive" />}
        </span>
      </MenuRow>
      {/* Beside the menu, so it covers no link; in a phone's sheet there is no room there. */}
      <DropdownMenuContent
        side={place === "sheet" ? "bottom" : "right"}
        className="min-w-[max(14rem,var(--anchor-width))]"
      >
        <DropdownMenuGroup>
          <DropdownMenuGroupLabel>
            <span className="block truncate text-sm text-foreground">{member.name}</span>
            <span className="block truncate font-normal">{member.email}</span>
          </DropdownMenuGroupLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        {props.children && (
          <>
            {props.children}
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuItem value="sign-out" destructive onClick={props.onSignOut}>
          <LogOutIcon aria-hidden="true" />
          Cerrar sesión
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
