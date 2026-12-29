import { Link, createLink, useRouter, useRouterState } from "@tanstack/react-router";
import type { LinkProps } from "@tanstack/react-router";
import { Button as ButtonPart } from "@ui-sdk/react/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@ui-sdk/react/collapsible";
import { cn } from "cn";
import { ChevronRightIcon, PanelLeftIcon } from "lucide-react";
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ComponentProps, ComponentType, MouseEvent, ReactElement, ReactNode } from "react";

import { Badge } from "#/components/ui/badge.tsx";
import { Button } from "#/components/ui/button.tsx";
import { IconTooltip } from "#/components/ui/icon-tooltip.tsx";
import { Sheet, SheetContent, SheetHeader } from "#/components/ui/sheet.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { rememberSidebar } from "#/lib/sidebar-state.ts";

// What every signed-in page sits in: the app's menu and, beside it, the page as a panel. Look:
// shadcn/ui's sidebar, inset (MIT, LICENSE-shadcn-ui.txt).

interface Frame {
  isFolded: boolean;
  fold: (isFolded: boolean) => void;
  /** Opens the menu on a phone, where it is a sheet. */
  openMenu: () => void;
}

const FrameContext = createContext<Frame | null>(null);
export const useIsInFrame = () => useContext(FrameContext) !== null;

/** Where the menu is drawn: beside the page, there with its icons alone, or in a phone's sheet. */
const PlaceContext = createContext<"beside" | "folded" | "sheet">("beside");
export const useMenuPlace = () => useContext(PlaceContext);

export function AppFrame(props: {
  /** What this browser left (`sidebarStartsFolded`). */
  startsFolded: boolean;
  /** The `AccountMenu`. */
  header: ReactNode;
  /** The `MainMenu`. */
  menu: ReactNode;
  /** `MenuLink`s that stay at the bottom. */
  footer?: ReactNode;
  children: ReactNode;
}) {
  const router = useRouter();
  const [isFolded, setFolded] = useState(props.startsFolded);
  const [isMenuOpen, setMenuOpen] = useState(false);

  // Any navigation closes the phone's menu. So does the browser's Back by itself, which a page with
  // unsaved changes holds to ask first, and a screen that grows, as a tablet that turns: its menu is
  // beside the page.
  useEffect(() => {
    const close = () => setMenuOpen(false);
    const wide = window.matchMedia("(width >= 48rem)");
    wide.addEventListener("change", close);
    window.addEventListener("popstate", close);
    const unsubscribe = router.subscribe("onBeforeNavigate", close);
    return () => {
      wide.removeEventListener("change", close);
      window.removeEventListener("popstate", close);
      unsubscribe();
    };
  }, [router]);

  const frame = useMemo<Frame>(
    () => ({
      isFolded,
      fold: (next) => {
        setFolded(next);
        rememberSidebar(next);
      },
      openMenu: () => setMenuOpen(true),
    }),
    [isFolded],
  );

  // Ctrl+B, or Cmd+B on a Mac, does what the menu's button does. Under a dialog the button is out of
  // reach, and so is the shortcut: the menu's `Cerrar sesión` would drop what a form there holds.
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      const isModified = (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey;
      if (!isModified || event.key.toLowerCase() !== "b") {
        return;
      }
      event.preventDefault();
      const isCovered =
        !isMenuOpen && document.querySelector("[role=dialog], [role=alertdialog]") !== null;
      if (event.repeat || isCovered) {
        return;
      }
      if (window.matchMedia("(width >= 48rem)").matches) {
        frame.fold(!frame.isFolded);
      } else {
        setMenuOpen((wasOpen) => !wasOpen);
      }
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, [frame, isMenuOpen]);

  // A link of the phone's menu closes it before its page loads: a page with unsaved changes asks
  // first, and its question would open behind the menu.
  const closeOnLink = ({ target }: MouseEvent) => {
    if (target instanceof Element && target.closest("a")) {
      setMenuOpen(false);
    }
  };

  const contents = (
    <>
      <div className="p-2">{props.header}</div>
      <Pages>{props.menu}</Pages>
      {props.footer && <ul className="flex flex-col gap-1 p-2">{props.footer}</ul>}
    </>
  );
  return (
    <FrameContext value={frame}>
      <NavigationProgress />
      <div className="flex min-h-svh w-full bg-sidebar">
        <aside
          className={cn(
            "sticky top-0 hidden h-svh shrink-0 flex-col p-2 text-sidebar-foreground transition-[width] duration-200 ease-linear motion-reduce:transition-none md:flex",
            isFolded ? "w-16" : "w-64",
          )}
        >
          <PlaceContext value={isFolded ? "folded" : "beside"}>{contents}</PlaceContext>
        </aside>
        <Sheet open={isMenuOpen} onOpenChange={setMenuOpen}>
          <SheetContent
            side="left"
            hideClose
            className="w-72 gap-0 bg-sidebar text-sidebar-foreground"
            onClick={closeOnLink}
          >
            <SheetHeader
              className="sr-only"
              title="Menú"
              description="Las páginas de la aplicación."
            />
            <PlaceContext value="sheet">{contents}</PlaceContext>
          </SheetContent>
        </Sheet>
        <main className="relative flex w-full min-w-0 flex-1 flex-col bg-background md:my-2 md:mr-2 md:rounded-xl md:shadow-sm">
          {props.children}
        </main>
      </div>
    </FrameContext>
  );
}

/** The menu's pages, which scroll with no scrollbar and fade at an edge with more past it. */
function Pages({ children }: { children: ReactNode }) {
  const list = useRef<HTMLElement>(null);
  const [more, setMore] = useState({ above: false, below: false });
  useEffect(() => {
    const element = list.current;
    if (!element) {
      return;
    }
    const look = () => {
      const above = element.scrollTop > 1;
      const below = element.scrollHeight - element.clientHeight - element.scrollTop > 1;
      setMore((last) => (last.above === above && last.below === below ? last : { above, below }));
    };
    element.addEventListener("scroll", look, { passive: true });
    // Its own size, and its content's: a folder that opens.
    const sizes = new ResizeObserver(look);
    sizes.observe(element);
    for (const child of element.children) {
      sizes.observe(child);
    }
    return () => {
      element.removeEventListener("scroll", look);
      sizes.disconnect();
    };
  }, []);
  return (
    <nav
      ref={list}
      aria-label="Menú principal"
      className={cn(
        "min-h-0 flex-1 scroll-py-8 [scrollbar-width:none] overflow-x-hidden overflow-y-auto overscroll-contain",
        more.above && "mask-t-from-[calc(100%-2rem)]",
        more.below && "mask-b-from-[calc(100%-2rem)]",
      )}
    >
      <div className="flex flex-col">{children}</div>
    </nav>
  );
}

/** A thin bar across the top while a page loads, only past 160ms: a quick one shows nothing. */
export function NavigationProgress() {
  const isPending = useRouterState({ select: ({ status }) => status === "pending" });
  return (
    isPending && (
      <div
        aria-hidden="true"
        data-slot="navigation-progress"
        className="fixed top-0 left-0 z-50 h-0.5 w-[90vw] animate-in bg-primary delay-160 duration-8000 ease-out fill-mode-both slide-in-from-left"
      />
    )
  );
}

/** Folds the menu to its icons or, on a phone, opens it. */
export function MenuButton({ className }: { className?: string }) {
  const frame = useContext(FrameContext);
  if (!frame) {
    return null;
  }
  const { isFolded, fold, openMenu } = frame;
  const button = (label: string, shown: string, onClick: () => void) => (
    <IconTooltip
      label={label}
      render={
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={label}
          className={cn("-ml-1", shown, className)}
          onClick={onClick}
        />
      }
    >
      <PanelLeftIcon aria-hidden="true" />
    </IconTooltip>
  );
  return (
    <>
      {button("Abrir menú", "md:hidden", openMenu)}
      {button(isFolded ? "Mostrar menú" : "Achicar menú", "max-md:hidden", () => fold(!isFolded))}
    </>
  );
}

/** lucide's, or a brand's mark that lucide leaves out. */
export type MenuIcon = ComponentType<{ className?: string }>;

const rowClassName =
  "relative flex w-full items-center gap-2 overflow-hidden rounded-md text-left text-sm whitespace-nowrap outline-none hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset aria-[current=page]:bg-sidebar-foreground/8 [&_svg]:size-4 [&_svg]:shrink-0";

/** A row of the menu: while it shows icons alone, its words are in a tooltip. */
export function MenuRow(props: {
  /** The link or the button. */
  render: ReactElement;
  label: string;
  /** What to know besides its name, for the tooltip: what `aside` shows. */
  note?: string;
  /** Its icon. */
  children: ReactNode;
  aside?: ReactNode;
  /** Over the icon while it stands alone, in place of `aside`. */
  dot?: ReactNode;
  className?: string;
}) {
  const isFolded = useMenuPlace() === "folded";
  return (
    <Tooltip disabled={!isFolded}>
      <TooltipTrigger
        render={props.render}
        className={cn(
          rowClassName,
          "h-8 p-2 aria-[current=page]:font-semibold pointer-coarse:h-10",
          props.className,
        )}
      >
        {props.children}
        <span className={isFolded ? "sr-only" : "min-w-0 flex-1 truncate"}>{props.label}</span>{" "}
        {props.aside && (
          <span className={isFolded ? "sr-only" : "flex shrink-0 items-center gap-2"}>
            {props.aside}
          </span>
        )}
        {isFolded && props.dot}
      </TooltipTrigger>
      <TooltipContent side="right">
        {props.note === undefined ? props.label : `${props.label}: ${props.note}`}
      </TooltipContent>
    </Tooltip>
  );
}

/** Over an icon's corner. */
export const CornerDot = ({ className }: { className: string }) => (
  <span
    aria-hidden="true"
    className={cn("absolute top-1 right-1 size-2 rounded-full ring-2 ring-sidebar", className)}
  />
);

/** The router marks every link to the page that is open, whatever its props say. */
const UnmarkedLink = createLink((props: ComponentProps<"a">) => (
  <a {...props} aria-current={undefined} />
));

type Path = NonNullable<LinkProps["to"]>;

/** A row that opens a page, and is marked on it. A button part too: the assistant sees only UI SDK's. */
export const MenuLink = (
  props: {
    to: Path;
    icon: MenuIcon;
    /** Another row names its page: this one is never marked. */
    isShortcut?: boolean;
  } & Pick<ComponentProps<typeof MenuRow>, "label" | "note" | "aside" | "dot">,
) => {
  const { to, icon: Icon, isShortcut = false, ...row } = props;
  return (
    <li>
      <MenuRow
        {...row}
        render={
          <ButtonPart
            render={
              isShortcut ? (
                <UnmarkedLink to={to} />
              ) : (
                <Link to={to} activeOptions={{ exact: to === "/" }} />
              )
            }
          />
        }
      >
        <Icon aria-hidden="true" />
      </MenuRow>
    </li>
  );
};

export interface MenuPage {
  label: string;
  to: Path;
  icon: MenuIcon;
  /** Shown past zero: red for what waits on someone, grey for the rest. */
  count?: {
    value: number;
    isUrgent?: boolean;
    /** Such as `sin leer`, after the number. */ words: string;
  };
}

/** Opens its entries, and is no page of its own. */
export interface MenuFolder {
  label: string;
  icon: MenuIcon;
  entries: { label: string; to: Path }[];
}

export interface MenuGroup {
  label: string;
  items: (MenuPage | MenuFolder)[];
}

/** The app's pages: by group once they are more than five, for whom they are drawn. */
export function MainMenu({ groups }: { groups: MenuGroup[] }) {
  const isFolded = useMenuPlace() === "folded";
  const links = groups.flatMap(({ items }) =>
    items.flatMap((item) => ("entries" in item ? item.entries : [item])),
  );
  const isGrouped = links.length > 5;
  const shown = isGrouped
    ? groups.filter(({ items }) => items.length > 0)
    : [{ label: "", items: groups.flatMap(({ items }) => items) }];
  return shown.map(({ label, items }) => (
    <div key={label} className="flex flex-col p-2">
      {isGrouped && (
        <h2
          className={cn(
            "flex h-8 shrink-0 items-center px-2 text-xs font-medium whitespace-nowrap text-sidebar-foreground/70 transition-[margin,opacity] duration-200 ease-linear motion-reduce:transition-none",
            isFolded && "-mt-8 opacity-0",
          )}
        >
          {label}
        </h2>
      )}
      <ul className="flex flex-col gap-1">
        {items.map((item) =>
          "entries" in item ? (
            <Folder key={item.label} folder={item} />
          ) : (
            <Page key={item.label} page={item} />
          ),
        )}
      </ul>
    </div>
  ));
}

function Page({ page: { count, ...link } }: { page: MenuPage }) {
  if (count === undefined || count.value === 0) {
    return <MenuLink {...link} />;
  }
  return (
    <MenuLink
      {...link}
      note={`${count.value} ${count.words}`}
      aside={
        <Badge variant={count.isUrgent ? "destructive" : "secondary"}>
          {count.value} <span className="sr-only">{count.words}</span>
        </Badge>
      }
      dot={<CornerDot className={count.isUrgent ? "bg-destructive" : "bg-muted-foreground"} />}
    />
  );
}

const isUnder = (pathname: string, to: string) => pathname === to || pathname.startsWith(`${to}/`);

function Folder({ folder }: { folder: MenuFolder }) {
  const { icon: Icon, label, entries } = folder;
  const pathname = useRouterState({ select: ({ location }) => location.pathname });
  const current = entries.find(({ to }) => isUnder(pathname, to))?.to;
  const isCurrent = current !== undefined;
  const isFolded = useMenuPlace() === "folded";
  const frame = useContext(FrameContext);
  const row = useRef<HTMLLIElement>(null);
  const [isOpen, setOpen] = useState(isCurrent);
  /** Pressed open: its entries come into view, once the menu has unfolded. */
  const [isRevealing, setRevealing] = useState(false);
  // Going to one of its entries opens it, even if a person had closed it on another.
  const [lastCurrent, setLastCurrent] = useState(current);
  if (current !== lastCurrent) {
    setLastCurrent(current);
    setOpen(isOpen || isCurrent);
  }
  useEffect(() => {
    if (!isRevealing) {
      return;
    }
    const timer = setTimeout(() => {
      row.current?.scrollIntoView({ block: "nearest" });
      setRevealing(false);
    }, 220);
    return () => clearTimeout(timer);
  }, [isRevealing]);

  return (
    <Collapsible
      open={isOpen && !isFolded}
      onOpenChange={(next) => {
        // Only the folded menu: a phone's sheet leaves alone what this browser keeps.
        if (isFolded) {
          frame?.fold(false);
        }
        setOpen(next);
        setRevealing(next);
      }}
      render={<li ref={row} />}
    >
      <MenuRow
        label={label}
        className={(isFolded || !isOpen) && isCurrent ? "bg-sidebar-foreground/8" : undefined}
        render={<CollapsibleTrigger />}
        aside={
          <ChevronRightIcon
            aria-hidden="true"
            className={cn(
              "transition-transform motion-reduce:transition-none",
              isOpen && "rotate-90",
            )}
          />
        }
      >
        <Icon aria-hidden="true" />
      </MenuRow>
      <CollapsiblePanel>
        <ul className="mx-3.5 flex flex-col gap-1 border-l border-sidebar-border px-2.5 py-0.5">
          {entries.map((entry) => (
            <li key={entry.label}>
              <ButtonPart
                className={cn(
                  rowClassName,
                  "h-7 px-2 aria-[current=page]:font-medium pointer-coarse:h-10",
                )}
                render={<Link to={entry.to} />}
              >
                <span className="truncate">{entry.label}</span>
              </ButtonPart>
            </li>
          ))}
        </ul>
      </CollapsiblePanel>
    </Collapsible>
  );
}
