// @vitest-environment jsdom
import "#/test-support/jsdom.ts";
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { PencilIcon } from "lucide-react";
import { useState } from "react";
import { expect, test, vi } from "vite-plus/test";

import { Button } from "#/components/ui/button.tsx";
import { ConfirmDialog } from "#/components/ui/confirm-dialog.tsx";
import { useDialogForm } from "#/components/ui/dialog-form.ts";
import { Dialog, DialogContent, DialogFooter, DialogHeader } from "#/components/ui/dialog.tsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { Field } from "#/components/ui/field.tsx";
import { Alert, AlertTitle } from "#/components/ui/alert.tsx";
import { useFocusFirstProblem } from "#/hooks/use-focus-first-problem.ts";
import { IconTooltip } from "#/components/ui/icon-tooltip.tsx";
import { Input } from "#/components/ui/input.tsx";
import { toast } from "#/components/ui/toast.ts";
import { Toaster } from "#/components/ui/toaster.tsx";

const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const escape = () =>
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape", code: "Escape" });
const nameBox = () => screen.getByRole("textbox", { name: "Nombre" });
const write = (value: string) => fireEvent.input(nameBox(), { target: { value } });

function NameForm(props: { isSaving?: boolean; onCancel: () => void }) {
  const [name, setName] = useState("Ana");
  const leave = useDialogForm({ values: { name }, isSaving: props.isSaving ?? false });
  return (
    <>
      <Field label="Nombre">
        <Input value={name} onValueChange={setName} />
      </Field>
      <DialogFooter>
        <Button onClick={() => leave(props.onCancel)}>Cancelar</Button>
      </DialogFooter>
    </>
  );
}

function FormDialog({ isSaving, onClose }: { isSaving?: boolean; onClose: () => void }) {
  const [open, setOpen] = useState(true);
  const change = (next: boolean) => {
    setOpen(next);
    onClose();
  };
  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent>
        <DialogHeader title="Editar cliente" />
        <NameForm isSaving={isSaving} onCancel={() => change(false)} />
      </DialogContent>
    </Dialog>
  );
}

const waysOut = [
  ["Cancelar", () => press("Cancelar")],
  ["the ✕", () => press("Cerrar")],
  ["Escape", escape],
] as const;

test.each(waysOut)("%s closes a dialog with nothing changed at once", async (_name, leave) => {
  const onClose = vi.fn();
  render(<FormDialog onClose={onClose} />);
  await screen.findByRole("dialog", { name: "Editar cliente" });
  leave();
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(onClose).toHaveBeenCalledOnce();
});

test.each(waysOut)("%s asks before losing what was written", async (_name, leave) => {
  const onClose = vi.fn();
  render(<FormDialog onClose={onClose} />);
  await screen.findByRole("dialog");
  nameBox().focus();
  write("Bea");
  leave();
  await screen.findByRole("group", { name: "¿Descartar los cambios?" });
  await waitFor(() =>
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Seguir editando" })),
  );
  expect(onClose).not.toHaveBeenCalled();
  press("Seguir editando");
  expect(nameBox()).toHaveProperty("value", "Bea");
  leave();
  press("Descartar");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(onClose).toHaveBeenCalledOnce();
});

/** The dialog on a page of its own, reached from `/`. */
async function openOnPage(dialog: React.ReactNode) {
  const root = createRootRoute();
  const page = (path: string, content: React.ReactNode) =>
    createRoute({ getParentRoute: () => root, path, component: () => content });
  const router = createRouter({
    routeTree: root.addChildren([page("/", "Inicio"), page("/clientes", dialog)]),
    history: createMemoryHistory({ initialEntries: ["/", "/clientes"], initialIndex: 1 }),
  });
  render(<RouterProvider router={router as never} />);
  await screen.findByRole("dialog");
  return router;
}
test("leaving the page asks before losing what was written, each time", async () => {
  const router = await openOnPage(<FormDialog onClose={() => {}} />);
  write("Bea");
  void router.navigate({ to: "/" });
  await screen.findByRole("group", { name: "¿Descartar los cambios?" });
  press("Seguir editando");
  expect(nameBox()).toHaveProperty("value", "Bea");
  expect(router.state.location.pathname).toBe("/clientes");

  void router.navigate({ to: "/" });
  await screen.findByRole("group", { name: "¿Descartar los cambios?" });
  press("Descartar");
  await screen.findByText("Inicio");
});

test("the page stays while a form saves", async () => {
  const router = await openOnPage(<FormDialog isSaving onClose={() => {}} />);
  write("Bea");
  void router.navigate({ to: "/" });
  await act(
    () =>
      new Promise((resolve) => {
        setTimeout(resolve, 50);
      }),
  );
  expect(router.state.location.pathname).toBe("/clientes");
  expect(nameBox()).toHaveProperty("value", "Bea");
  expect(screen.queryByRole("group", { name: "¿Descartar los cambios?" })).toBeNull();
});

test("a dialog that closes and goes on to another page asks nothing", async () => {
  let goOn = () => {};
  const router = await openOnPage(<FormDialog onClose={() => goOn()} />);
  goOn = () => void router.navigate({ to: "/" });
  write("Bea");
  press("Cancelar");
  press("Descartar");
  await screen.findByText("Inicio");
});

test("a form that failed as a whole puts the focus on what it says", () => {
  function Failing({ hasFailed }: { hasFailed: boolean }) {
    const [none] = useState(new Map());
    const form = useFocusFirstProblem(none, hasFailed);
    return (
      <form ref={form} method="post" noValidate>
        {hasFailed && (
          <Alert variant="destructive">
            <AlertTitle>No se guardó</AlertTitle>
          </Alert>
        )}
      </form>
    );
  }
  const { rerender } = render(<Failing hasFailed={false} />);
  rerender(<Failing hasFailed />);
  expect(document.activeElement).toBe(screen.getByRole("alert"));
});

test("Escape at the question goes back to the form, where it was", async () => {
  render(<FormDialog onClose={() => {}} />);
  await screen.findByRole("dialog");
  nameBox().focus();
  write("Bea");
  escape();
  await screen.findByText("¿Descartar los cambios?");
  escape();
  await waitFor(() => expect(screen.queryByText("¿Descartar los cambios?")).toBeNull());
  expect(document.activeElement).toBe(nameBox());
});

test("what was written and put back as it was asks nothing", async () => {
  const onClose = vi.fn();
  render(<FormDialog onClose={onClose} />);
  await screen.findByRole("dialog");
  write("Bea");
  write("Ana");
  press("Cerrar");
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
});

test("nothing closes a dialog while its form saves", async () => {
  const onClose = vi.fn();
  render(<FormDialog isSaving onClose={onClose} />);
  await screen.findByRole("dialog");
  press("Cancelar");
  press("Cerrar");
  escape();
  expect(onClose).not.toHaveBeenCalled();
  expect(screen.queryByText("¿Descartar los cambios?")).toBeNull();
});

function Confirmation(props: Partial<React.ComponentProps<typeof ConfirmDialog>>) {
  const [open, setOpen] = useState(true);
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={setOpen}
      title="¿Eliminar la nota?"
      description="No se puede recuperar."
      confirmLabel="Eliminar"
      onConfirm={() => {}}
      {...props}
    />
  );
}

test("a confirmation starts on Cancelar, and stays until its action ends", async () => {
  let end = () => {};
  render(
    <Confirmation
      onConfirm={() =>
        new Promise<void>((resolve) => {
          end = resolve;
        })
      }
    />,
  );
  await screen.findByRole("alertdialog", { name: "¿Eliminar la nota?" });
  await waitFor(() =>
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cancelar" })),
  );
  press("Eliminar");
  const action = screen.getByRole("button", { name: "Eliminar" });
  await waitFor(() => expect(action.getAttribute("aria-busy")).toBe("true"));
  escape();
  press("Cancelar");
  expect(screen.queryByRole("alertdialog")).not.toBeNull();
  await act(async () => end());
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
});

test("what a confirmation asks to pick cannot change while its action runs", async () => {
  render(
    <Confirmation onConfirm={() => new Promise(() => {})}>
      <Button>Elegir otra</Button>
    </Confirmation>,
  );
  await screen.findByRole("alertdialog");
  press("Eliminar");
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Elegir otra" }).matches(":disabled")).toBe(true),
  );
});

test("a confirmation closes after an action that failed", async () => {
  render(<Confirmation onConfirm={() => Promise.reject(new Error("refused"))} />);
  await screen.findByRole("alertdialog");
  press("Eliminar");
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
});

test("a confirmation takes a second answer", async () => {
  const onSelect = vi.fn();
  render(<Confirmation alternative={{ label: "Archivar", onSelect }} />);
  await screen.findByRole("alertdialog");
  press("Archivar");
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  expect(onSelect).toHaveBeenCalledOnce();
});

test("a menu opens from its button and runs what is picked", async () => {
  const onDelete = vi.fn();
  render(
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button />}>Acciones</DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuItem value="copy">Duplicar</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem value="delete" destructive onClick={onDelete}>
          Eliminar
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>,
  );
  press("Acciones");
  expect(await screen.findAllByRole("menuitem")).toHaveLength(2);
  fireEvent.click(screen.getByRole("menuitem", { name: "Eliminar" }));
  expect(onDelete).toHaveBeenCalledOnce();
});

test("an icon button's tooltip opens on the keyboard's focus", async () => {
  render(
    <IconTooltip label="Editar" render={<Button size="icon" aria-label="Editar el nombre" />}>
      <PencilIcon aria-hidden />
    </IconTooltip>,
  );
  fireEvent.keyDown(document.body, { key: "Tab" });
  screen.getByRole("button", { name: "Editar el nombre" }).focus();
  expect((await screen.findByRole("tooltip")).textContent).toBe("Editar");
});

test("a toast shows one line and closes by its button; a failure's stays longer", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    render(<Toaster />);
    act(() => {
      toast.success("Copiado.");
      toast.destructive("No pudimos guardar.");
    });
    expect(screen.getByRole("region", { name: "Avisos" })).toBeTruthy();
    const items = () => screen.queryAllByRole("listitem").map((item) => item.textContent);
    expect(items()).toHaveLength(2);
    await act(() => vi.advanceTimersByTimeAsync(6000));
    expect(items()).toEqual(["No pudimos guardar."]);
    press("Cerrar aviso");
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(items()).toEqual([]);
  } finally {
    vi.useRealTimers();
  }
});
