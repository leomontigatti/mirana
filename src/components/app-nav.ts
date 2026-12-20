import type { LinkProps } from "@tanstack/react-router";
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
import type { ComponentType } from "react";

import type { Role } from "#/lib/access.ts";

import { WhatsappIcon } from "#/components/whatsapp-icon.tsx";

// What the sidebar shows, apart from how: its groups, and who sees each link.
// It only spares a member a link to a screen that has nothing for them: each
// screen's own server functions decide what they may do there.

export const passwordChangePath = "/cambiar-contrasena";

const toReschedulePath = "/a-reprogramar";

export const notificationsPath = "/notificaciones";

type Path = NonNullable<LinkProps["to"]>;

/**
 * Where the WhatsApp screens sit: the inbox and its conversations, WhatsApp's
 * settings and templates, and the notifications, every kind of which is about
 * WhatsApp. The app redirects away from them while the deployment has
 * WhatsApp off (`src/lib/whatsapp-switch.ts`).
 */
const whatsappPaths = ["/conversaciones", "/whatsapp", notificationsPath] as const;

/** Whether `pathname` is one of the WhatsApp screens, or under one. */
export function isWhatsappPath(pathname: string) {
  return whatsappPaths.some((path) => isCurrentPath(pathname, path));
}

/** A link's icon: lucide's, or a brand's mark lucide leaves out (`WhatsappIcon`). */
type NavIcon = ComponentType<{ className?: string }>;

interface NavLink {
  label: string;
  to: Path;
  icon: NavIcon;
  adminOnly?: boolean;
  /** A WhatsApp screen, gone while the deployment has WhatsApp off. */
  whatsapp?: boolean;
}

/** A link that only opens its entries, each a page of its own. */
interface NavFolder {
  label: string;
  icon: NavIcon;
  adminOnly?: boolean;
  whatsapp?: boolean;
  entries: { label: string; to: Path }[];
}

const groups: { label: string; items: (NavLink | NavFolder)[] }[] = [
  {
    label: "Día a día",
    items: [
      { label: "Agenda", to: "/agenda", icon: CalendarDaysIcon },
      { label: "A reprogramar", to: toReschedulePath, icon: CalendarSyncIcon },
      { label: "Pacientes", to: "/pacientes", icon: UsersIcon },
      {
        label: "Conversaciones",
        to: "/conversaciones",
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

/** What the links count: the appointments to reschedule, `null` when the member may not see the list. */
export interface NavCounts {
  toReschedule: number | null;
}

function countOf(item: NavLink | NavFolder, counts: NavCounts) {
  return "to" in item && item.to === toReschedulePath ? (counts.toReschedule ?? 0) : 0;
}

/** The links `roles` see, each with its count; no WhatsApp screen's unless the deployment has it on. */
export function navFor(
  roles: readonly Role[],
  counts: NavCounts,
  { whatsappOn }: { whatsappOn: boolean },
) {
  const isAdmin = roles.includes("admin");
  return groups.map((group) => ({
    label: group.label,
    items: group.items
      .filter((item) => isAdmin || !item.adminOnly)
      .filter((item) => whatsappOn || !item.whatsapp)
      .filter(
        (item) => !("to" in item) || item.to !== toReschedulePath || counts.toReschedule !== null,
      )
      .map((item) => ({ ...item, count: countOf(item, counts) })),
  }));
}

/** Whether `pathname` is the link's page or one under it. */
export function isCurrentPath(pathname: string, to: string) {
  return pathname === to || pathname.startsWith(`${to}/`);
}

/** Whether `folder` stands open on `pathname`: the page is one of its entries, or under one. */
export function isOpenOn(pathname: string, folder: Pick<NavFolder, "entries">) {
  return folder.entries.some((entry) => isCurrentPath(pathname, entry.to));
}

/** A step of the breadcrumbs: a label, and the page it opens unless it is a folder. */
export interface SectionCrumb {
  label: string;
  to?: Path;
}

/** The pages the account menu opens rather than the menu's groups. */
const outsideTheMenu = [
  { label: "Notificaciones", to: notificationsPath },
  { label: "Cambiar contraseña", to: passwordChangePath },
] satisfies SectionCrumb[];

/** The steps to `pathname` through `item`: its link, or its folder and the folder's entry. */
function stepsTo(pathname: string, item: NavLink | NavFolder): SectionCrumb[] | null {
  if ("to" in item) {
    return isCurrentPath(pathname, item.to) ? [{ label: item.label, to: item.to }] : null;
  }
  const entry = item.entries.find((one) => isCurrentPath(pathname, one.to));
  return entry ? [{ label: item.label }, { label: entry.label, to: entry.to }] : null;
}

/**
 * The section `pathname` sits in, as the sidebar names it: its group, which is
 * no page, then its link, or its folder and the folder's entry. Empty outside
 * every section.
 */
export function sectionOf(pathname: string): SectionCrumb[] {
  const outside = outsideTheMenu.find((page) => isCurrentPath(pathname, page.to));
  if (outside) {
    return [outside];
  }
  for (const group of groups) {
    for (const item of group.items) {
      const steps = stepsTo(pathname, item);
      if (steps) {
        return [{ label: group.label }, ...steps];
      }
    }
  }
  return [];
}
