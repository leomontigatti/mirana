// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vite-plus/test";

import { Button } from "#/components/ui/button.tsx";
import { CardTitle } from "#/components/ui/card.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Label } from "#/components/ui/label.tsx";

afterEach(cleanup);

test("a pending submit keeps its name and its focus, and submits nothing", () => {
  const onSubmit = vi.fn((event: { preventDefault: () => void }) => event.preventDefault());
  const form = (pending: boolean) => (
    <form method="post" noValidate onSubmit={onSubmit}>
      <Button type="submit" pending={pending}>
        Guardar
      </Button>
    </form>
  );
  const { rerender } = render(form(false));
  const button = screen.getByRole("button", { name: "Guardar" });
  button.focus();
  fireEvent.click(button);
  expect(onSubmit).toHaveBeenCalledTimes(1);

  rerender(form(true));
  expect(screen.getByRole("button", { name: "Guardar", busy: true })).toBe(document.activeElement);
  fireEvent.click(button);
  expect(onSubmit).toHaveBeenCalledTimes(1);
});

test("a button whose action returns a promise spins until it settles, and takes no second press", async () => {
  let finish = () => {};
  const saved = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const save = vi.fn(() => saved);
  render(<Button onClick={save}>Guardar</Button>);
  const button = screen.getByRole("button", { name: "Guardar" });
  const spinner = () => button.querySelector("[data-slot=spinner]");

  fireEvent.click(button);
  await waitFor(() => expect(spinner()).not.toBeNull());
  expect(screen.getByRole("button", { name: "Guardar", busy: true })).toBe(button);
  fireEvent.click(button);
  expect(save).toHaveBeenCalledTimes(1);

  finish();
  await waitFor(() => expect(spinner()).toBeNull());
});

test("a disabled button is natively disabled, and a link drawn as a button stays a link", () => {
  render(
    <>
      <Button disabled>Guardar</Button>
      <Button render={<a href="/pedidos" />}>Pedidos</Button>
    </>,
  );
  expect(screen.getByRole("button", { name: "Guardar" })).toHaveProperty("disabled", true);
  expect(screen.getByRole("link", { name: "Pedidos" }).getAttribute("href")).toBe("/pedidos");
});

test("a label names its input, which reports what is typed", () => {
  const onValueChange = vi.fn<(value: string) => void>();
  render(
    <>
      <Label htmlFor="name">Nombre</Label>
      <Input id="name" onValueChange={(value) => onValueChange(value)} />
    </>,
  );
  fireEvent.input(screen.getByRole("textbox", { name: "Nombre" }), { target: { value: "Ana" } });
  expect(onValueChange).toHaveBeenCalledWith("Ana");
});

test("a card's title is a heading, of the level the page needs", () => {
  render(
    <>
      <CardTitle>Datos</CardTitle>
      <CardTitle render={<h1 />}>Ingresar</CardTitle>
    </>,
  );
  expect(screen.getByRole("heading", { level: 2, name: "Datos" })).toBeTruthy();
  expect(screen.getByRole("heading", { level: 1, name: "Ingresar" })).toBeTruthy();
});
