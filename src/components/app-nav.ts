import {
  CalendarDaysIcon,
  CalendarSearchIcon,
  CalendarSyncIcon,
  CalendarXIcon,
  ClockIcon,
  DoorOpenIcon,
  MessagesSquareIcon,
  ShieldIcon,
  StethoscopeIcon,
  TreePalmIcon,
  UserCogIcon,
  UsersIcon,
} from "lucide-react";
import type { MenuFolder, MenuGroup, MenuPage } from "#/components/ui/sidebar.tsx";
import type { Parent } from "#/components/ui/top-bar.tsx";
import type { Role } from "#/lib/access.ts";

import { WhatsappIcon } from "#/components/whatsapp-icon.tsx";

// What the menu shows, apart from how: its groups, and who sees each link.
// It only spares a member a link to a screen that has nothing for them: each
// screen's own server functions decide what they may do there.

export const passwordChangePath = "/cambiar-contrasena";

const toReschedulePath = "/a-reprogramar";

const conversationsPath = "/conversaciones";

export const notificationsPath = "/notificaciones";

/**
 * Where the WhatsApp screens sit: the inbox and its conversations, WhatsApp's
 * settings and templates, and the notifications, every kind of which is about
 * WhatsApp. The app redirects away from them while the deployment has
 * WhatsApp off (`src/lib/whatsapp-switch.ts`).
 */
const whatsappPaths = [conversationsPath, "/whatsapp", notificationsPath] as const;

/** Whether `pathname` is one of the WhatsApp screens, or under one. */
export function isWhatsappPath(pathname: string) {
  return whatsappPaths.some((path) => isCurrentPath(pathname, path));
}

interface Shown {
  adminOnly?: boolean;
  /** A WhatsApp screen, gone while the deployment has WhatsApp off. */
  whatsapp?: boolean;
}

const groups: { label: string; items: ((MenuPage | MenuFolder) & Shown)[] }[] = [
  {
    label: "Día a día",
    items: [
      { label: "Agenda", to: "/agenda", icon: CalendarDaysIcon },
      { label: "A reprogramar", to: toReschedulePath, icon: CalendarSyncIcon },
      { label: "Pacientes", to: "/pacientes", icon: UsersIcon },
      {
        label: "Conversaciones",
        to: conversationsPath,
        icon: MessagesSquareIcon,
        whatsapp: true,
      },
      { label: "Disponibilidad", to: "/disponibilidad", icon: CalendarSearchIcon },
    ],
  },
  {
    label: "Profesionales",
    items: [
      { label: "Horarios", to: "/horarios", icon: ClockIcon },
      { label: "Prestaciones", to: "/prestaciones", icon: StethoscopeIcon },
      { label: "Licencias", to: "/licencias", icon: TreePalmIcon },
    ],
  },
  {
    label: "Administración",
    items: [
      { label: "Consultorios", to: "/consultorios", icon: DoorOpenIcon },
      { label: "Cierres", to: "/cierres", icon: CalendarXIcon },
      { label: "Obras sociales", to: "/obras-sociales", icon: ShieldIcon, adminOnly: true },
      { label: "Personal", to: "/personal", icon: UserCogIcon, adminOnly: true },
      {
        label: "WhatsApp",
        icon: WhatsappIcon,
        adminOnly: true,
        whatsapp: true,
        entries: [
          { label: "Configuración", to: "/whatsapp/configuracion" },
          { label: "Plantillas", to: "/whatsapp/plantillas" },
        ],
      },
    ],
  },
];

export interface NavCounts {
  /** The appointments to reschedule, `null` when the member may not see the list. */
  toReschedule: number | null;
  /** The conversations with something nobody has read. */
  unreadConversations: number;
}

/** The groups and links `roles` see; no WhatsApp screen's unless the deployment has it on. */
export function navFor(
  roles: readonly Role[],
  { toReschedule, unreadConversations }: NavCounts,
  { whatsappOn }: { whatsappOn: boolean },
): MenuGroup[] {
  const isAdmin = roles.includes("admin");
  const counts = new Map<string, MenuPage["count"]>([
    [conversationsPath, { value: unreadConversations, words: "sin leer" }],
    [toReschedulePath, { value: toReschedule ?? 0, isUrgent: true, words: "por reprogramar" }],
  ]);
  const isShown = ({ adminOnly, whatsapp, ...item }: (MenuPage | MenuFolder) & Shown) =>
    (!adminOnly || isAdmin) &&
    (!whatsapp || whatsappOn) &&
    !(toReschedule === null && "to" in item && item.to === toReschedulePath);
  return groups.map(({ label, items }) => ({
    label,
    items: items.filter(isShown).map(({ adminOnly: _admin, whatsapp: _whatsapp, ...item }) => {
      const count = "to" in item ? counts.get(item.to) : undefined;
      return count ? { ...item, count } : item;
    }),
  }));
}

/** Whether `pathname` is the link's page or one under it. */
export function isCurrentPath(pathname: string, to: string) {
  return pathname === to || pathname.startsWith(`${to}/`);
}

/** The pages the account menu opens rather than the menu's groups. */
const outsideTheMenu = [
  { label: "Notificaciones", to: notificationsPath },
  { label: "Cambiar contraseña", to: passwordChangePath },
] satisfies Parent[];

/** The steps to `pathname` through `item`: its link, or its folder and the folder's entry. */
function stepsTo(pathname: string, item: MenuPage | MenuFolder): Parent[] | null {
  if ("to" in item) {
    return isCurrentPath(pathname, item.to) ? [{ label: item.label, to: item.to }] : null;
  }
  const entry = item.entries.find((one) => isCurrentPath(pathname, one.to));
  return entry ? [{ label: item.label }, { label: entry.label, to: entry.to }] : null;
}

/**
 * The section `pathname` sits in, as the menu names it: its link, or its folder, which is no page,
 * and the folder's entry. Empty outside every section.
 */
export function sectionOf(pathname: string): Parent[] {
  const outside = outsideTheMenu.find((page) => isCurrentPath(pathname, page.to));
  if (outside) {
    return [outside];
  }
  for (const group of groups) {
    for (const item of group.items) {
      const steps = stepsTo(pathname, item);
      if (steps) {
        return steps;
      }
    }
  }
  return [];
}
