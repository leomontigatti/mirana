// @vitest-environment jsdom
import "#/test-support/jsdom.ts";

import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { HouseIcon, StoreIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { afterEach, expect, test, vi } from "vite-plus/test";

import { AccountMenu } from "#/components/ui/account-menu.tsx";
import { DropdownMenuItem } from "#/components/ui/dropdown-menu.tsx";
import { FailedPage, MissingRecord } from "#/components/ui/page-notice.tsx";
import {
  ActionsMenu,
  EditButton,
  HeaderButton,
  ListPage,
  RecordLink,
  RecordPage,
} from "#/components/ui/record-page.tsx";
import { AppFrame, MainMenu, MenuLink } from "#/components/ui/sidebar.tsx";
import type { MenuGroup } from "#/components/ui/sidebar.tsx";
import { TopBar } from "#/components/ui/top-bar.tsx";
import { rememberSidebar, sidebarStartsFolded } from "#/lib/sidebar-state.ts";

// jsdom has none: whether a row comes into view is for a browser.
Element.prototype.scrollIntoView = () => {};

afterEach(() => {
  vi.restoreAllMocks();
  document.cookie = "sidebar_state=; path=/; max-age=0";
});

// The parts take any project's paths, and no project's are here: `/` stands for them all.
const page = (label: string) => ({ label, to: "/" as const, icon: HouseIcon });
const few: MenuGroup[] = [{ label: "Día a día", items: [page("Inicio"), page("Clientes")] }];

const folder = {
  label: "WhatsApp",
  icon: HouseIcon,
  entries: [
    { label: "Plantillas", to: "/x" },
    { label: "Avisos", to: "/y" },
  ],
};
const withFolder = <MainMenu groups={[{ label: "", items: [folder] } as never]} />;

/** The frame at `/`, with `content` as its page. */
async function open(
  content: ReactNode,
  frame: Partial<Omit<ComponentProps<typeof AppFrame>, "children">> = {},
) {
  const root = createRootRoute({
    component: () => (
      <AppFrame startsFolded={false} header={null} menu={<MainMenu groups={few} />} {...frame}>
        <Outlet />
      </AppFrame>
    ),
  });
  const index = createRoute({ getParentRoute: () => root, path: "/", component: () => content });
  const router = createRouter({
    routeTree: root.addChildren([index]),
    history: createMemoryHistory(),
  });
  render(<RouterProvider router={router as never} />);
  await screen.findByRole("main");
  return router;
}

const beside = () => within(screen.getByRole("complementary"));
const button = (name: string) => screen.getByRole("button", { name });

test("the menu folds to its icons, keeps their names and notes how it was left", async () => {
  await open(<TopBar title="Inicio" />);
  expect(sidebarStartsFolded()).toBe(false);
  fireEvent.click(button("Achicar menú"));
  expect(sidebarStartsFolded()).toBe(true);
  const link = beside().getByRole("link", { name: "Clientes" });
  fireEvent.keyDown(document.body, { key: "Tab" });
  link.focus();
  expect((await screen.findByRole("tooltip")).textContent).toBe("Clientes");

  fireEvent.click(button("Mostrar menú"));
  expect(sidebarStartsFolded()).toBe(false);
});

test("Ctrl+B and Cmd+B fold the menu and unfold it, held down once", async () => {
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query) =>
      ({ matches: true, media: query, addEventListener() {}, removeEventListener() {} }) as never,
  );
  await open(<TopBar title="Inicio" />);
  const pressB = (how: KeyboardEventInit) => fireEvent.keyDown(document.body, { key: "b", ...how });
  pressB({ ctrlKey: true });
  pressB({ ctrlKey: true, repeat: true });
  expect(sidebarStartsFolded()).toBe(true);
  expect(button("Mostrar menú")).toBeTruthy();
  pressB({ metaKey: true });
  expect(sidebarStartsFolded()).toBe(false);
  pressB({});
  pressB({ ctrlKey: true, shiftKey: true });
  expect(sidebarStartsFolded()).toBe(false);
});

test.each(["dialog", "alertdialog"])("Ctrl+B leaves the menu alone under a %s", async (role) => {
  await open(
    <>
      <TopBar title="Inicio" />
      <div role={role} aria-label="Nuevo cliente" />
    </>,
  );
  // The menu on a phone's width, which has the way out of the session, and beside the page.
  for (const matches of [false, true]) {
    vi.spyOn(window, "matchMedia").mockReturnValue({ matches } as never);
    fireEvent.keyDown(document.body, { key: "b", ctrlKey: true });
  }
  expect(screen.queryByRole("dialog", { name: "Menú" })).toBeNull();
  expect(sidebarStartsFolded()).toBe(false);
});

test("the menu's groups are named only past five pages", async () => {
  const names = ["Uno", "Dos", "Tres", "Cuatro", "Cinco", "Seis"].map(page);
  const groups = (count: number) => [
    { label: "Día a día", items: names.slice(0, 2) },
    { label: "Administración", items: names.slice(2, count) },
    { label: "Vacío", items: [] },
  ];
  await open(null, {
    menu: <MainMenu groups={groups(5)} />,
    footer: <MainMenu groups={groups(6)} />,
  });
  expect(within(beside().getByRole("navigation")).queryAllByRole("heading")).toEqual([]);
  expect(
    beside()
      .getAllByRole("heading")
      .map(({ textContent }) => textContent),
  ).toEqual(["Día a día", "Administración"]);
});

test("a page's count is said with its name, and zero says nothing", async () => {
  const counted = (value: number, label: string) => ({
    ...page(label),
    count: { value, words: "sin leer" },
  });
  await open(null, {
    menu: <MainMenu groups={[{ label: "", items: [counted(3, "Chats"), counted(0, "Avisos")] }]} />,
  });
  expect(beside().getByRole("link", { name: /^Chats\s*3 sin leer$/ })).toBeTruthy();
  expect(beside().getByRole("link", { name: "Avisos" }).textContent.trim()).toBe("Avisos");
});

test("only the page's own link is marked, not a shortcut to it", async () => {
  await open(null, { footer: <MenuLink {...page("Computadora")} isShortcut /> });
  const marked = (name: string) =>
    beside().getByRole("link", { name }).getAttribute("aria-current");
  expect([marked("Inicio"), marked("Computadora")]).toEqual(["page", null]);
});

test("a folder opens its entries, and unfolds the menu to show them", async () => {
  await open(<TopBar />, {
    startsFolded: true,
    menu: withFolder,
  });
  expect(beside().queryByRole("link", { name: "Plantillas" })).toBeNull();
  fireEvent.click(beside().getByRole("button", { name: "WhatsApp" }));
  expect(beside().getByRole("link", { name: "Plantillas" })).toBeTruthy();
  expect(button("Achicar menú")).toBeTruthy();

  fireEvent.click(beside().getByRole("button", { name: "WhatsApp" }));
  await waitFor(() => expect(beside().queryByRole("link", { name: "Plantillas" })).toBeNull());
});

test("a folder in a phone's menu leaves the computer's as it was left", async () => {
  rememberSidebar(true);
  await open(<TopBar />, {
    startsFolded: true,
    menu: withFolder,
  });
  fireEvent.click(button("Abrir menú"));
  const sheet = within(await screen.findByRole("dialog", { name: "Menú" }));
  fireEvent.click(sheet.getByRole("button", { name: "WhatsApp" }));
  expect(sheet.getByRole("link", { name: "Plantillas" })).toBeTruthy();
  expect(sidebarStartsFolded()).toBe(true);
});

test("a phone's menu is a sheet, which a navigation closes", async () => {
  const router = await open(<TopBar title="Inicio" />);
  fireEvent.click(button("Abrir menú"));
  await screen.findByRole("dialog", { name: "Menú" });
  void router.navigate({ to: "/" });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

test("a link of a phone's menu closes it, and so does Back, even when the page asks before letting go", async () => {
  const router = await open(<TopBar title="Inicio" />, { menu: withFolder });
  router.history.block({ blockerFn: () => true });
  fireEvent.click(button("Abrir menú"));
  const sheet = within(await screen.findByRole("dialog", { name: "Menú" }));
  fireEvent.click(sheet.getByRole("button", { name: "WhatsApp" }));
  fireEvent.click(sheet.getByRole("link", { name: "Plantillas" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(router.state.location.pathname).toBe("/");

  fireEvent.click(button("Abrir menú"));
  await screen.findByRole("dialog", { name: "Menú" });
  fireEvent.popState(window);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

test("on a record, the links to its list are not marked as the page that is open", async () => {
  const root = createRootRoute();
  const record = createRoute({
    getParentRoute: () => root,
    path: "/$id",
    component: () => <TopBar parents={[{ label: "Clientes", to: "/" }]} title="Ana Prueba" />,
  });
  const router = createRouter({
    routeTree: root.addChildren([record]),
    history: createMemoryHistory({ initialEntries: ["/1"] }),
  });
  render(<RouterProvider router={router as never} />);
  await screen.findByRole("heading", { name: "Ana Prueba" });
  const links = screen.getAllByRole("link");
  expect(links.map((link) => link.getAttribute("aria-current"))).toEqual([null, null]);
});

test("a folder closed by hand opens again on another of its entries", async () => {
  const root = createRootRoute({
    component: () => (
      <AppFrame startsFolded={false} header={null} menu={withFolder}>
        <Outlet />
      </AppFrame>
    ),
  });
  const page = createRoute({ getParentRoute: () => root, path: "/$name", component: () => null });
  const router = createRouter({
    routeTree: root.addChildren([page]),
    history: createMemoryHistory({ initialEntries: ["/x"] }),
  });
  render(<RouterProvider router={router as never} />);
  await screen.findByRole("link", { name: "Plantillas" });
  fireEvent.click(beside().getByRole("button", { name: "WhatsApp" }));
  await waitFor(() => expect(beside().queryByRole("link", { name: "Plantillas" })).toBeNull());
  void router.navigate({ to: "/y" as never });
  expect(await screen.findByRole("link", { name: "Avisos" })).toBeTruthy();
});

test("the top bar names the page, and offers the list it is in", async () => {
  await open(
    <TopBar
      parents={[{ label: "WhatsApp" }, { label: "Plantillas", to: "/" }]}
      title="Recordatorio"
      status="Archivada"
      actions={<button type="button">Editar</button>}
    />,
  );
  const bar = within(screen.getByRole("banner"));
  expect(bar.getByRole("heading", { level: 1 }).textContent).toBe("Recordatorio");
  const path = within(bar.getByRole("navigation"));
  expect(path.getByText("WhatsApp").closest("a")).toBeNull();
  expect(path.getByRole("link", { name: "Plantillas" })).toBeTruthy();
  expect(bar.getByRole("link", { name: "Volver a Plantillas" })).toBeTruthy();
});

test("the organization opens the member's account, with the way out", async () => {
  const onSignOut = vi.fn();
  await open(null, {
    header: (
      <AccountMenu
        organization="Taller"
        icon={StoreIcon}
        member={{ name: "Rita Prueba", email: "rita@ejemplo.com" }}
        news="2 notificaciones sin leer"
        onSignOut={onSignOut}
      >
        <DropdownMenuItem value="password">Cambiar contraseña</DropdownMenuItem>
      </AccountMenu>
    ),
  });
  fireEvent.click(button("Taller 2 notificaciones sin leer"));
  const menu = within(await screen.findByRole("menu"));
  expect(menu.getByText("rita@ejemplo.com")).toBeTruthy();
  expect(menu.getByRole("menuitem", { name: "Cambiar contraseña" })).toBeTruthy();
  fireEvent.click(menu.getByRole("menuitem", { name: "Cerrar sesión" }));
  expect(onSignOut).toHaveBeenCalledTimes(1);
});

test("a record that is not there says so under its section, and offers its list", async () => {
  const list = { label: "Clientes", to: "/" } as const;
  await open(<MissingRecord title="No encontramos este cliente" list={list} />);
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Clientes");
  expect(screen.getByText("No encontramos este cliente")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Volver a Clientes" })).toBeTruthy();
});

test("a page that failed to load tries again", async () => {
  let isDown = true;
  const root = createRootRoute();
  const index = createRoute({
    getParentRoute: () => root,
    path: "/",
    loader: () => {
      if (isDown) {
        throw new Error("down");
      }
    },
    component: () => "Todo bien",
  });
  const router = createRouter({
    routeTree: root.addChildren([index]),
    history: createMemoryHistory(),
    defaultErrorComponent: FailedPage,
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
  render(<RouterProvider router={router as never} />);
  await screen.findByRole("heading", { name: "No pudimos cargar esta página" });
  // No menu is around it here, so it is the page's landmark and has the way home.
  expect(within(screen.getByRole("main")).getByRole("link", { name: "Ir al inicio" })).toBeTruthy();
  isDown = false;
  fireEvent.click(button("Probar de nuevo"));
  await screen.findByText("Todo bien");
  vi.restoreAllMocks();
});

test("a list's page has its name, its create and the links to its records", async () => {
  const onClick = vi.fn();
  await open(
    <ListPage
      title="Clientes"
      action={<HeaderButton icon={HouseIcon} label="Nuevo cliente" onClick={onClick} />}
    >
      <RecordLink to="/">Ana Prueba</RecordLink>
    </ListPage>,
  );
  expect(screen.getByRole("heading", { level: 1, name: "Clientes" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Ana Prueba" }).getAttribute("href")).toBe("/");
  fireEvent.click(screen.getByRole("button", { name: "Nuevo cliente" }));
  expect(onClick).toHaveBeenCalledOnce();
});

test("a list inside a record's section has the way back to it", async () => {
  await open(
    <ListPage title="Ana Prueba" parent={{ label: "Clientes", to: "/" }}>
      <RecordLink to="/">Lunes a viernes</RecordLink>
    </ListPage>,
  );
  expect(screen.getByRole("heading", { level: 1, name: "Ana Prueba" })).toBeTruthy();
  expect(screen.getAllByRole("link", { name: /Clientes/ }).length).toBeGreaterThan(0);
});

test("a record's page has the way back to its list, its actions and its narrow column", async () => {
  const onArchive = vi.fn();
  const onEdit = vi.fn();
  const parent = { label: "Clientes", to: "/" as const };
  await open(
    <RecordPage
      title="Ana Prueba"
      parent={parent}
      actions={
        <ActionsMenu>
          <DropdownMenuItem value="archive" onClick={onArchive}>
            Archivar
          </DropdownMenuItem>
        </ActionsMenu>
      }
      side={<p>Vehículos</p>}
    >
      <EditButton onClick={onEdit} />
    </RecordPage>,
  );
  expect(screen.getByRole("heading", { level: 1, name: "Ana Prueba" })).toBeTruthy();
  expect(screen.getAllByRole("link", { name: /Clientes/ }).length).toBeGreaterThan(0);
  expect(screen.getByText("Vehículos")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Editar" }));
  expect(onEdit).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole("button", { name: "Acciones" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Archivar" }));
  await waitFor(() => expect(onArchive).toHaveBeenCalledOnce());
});
