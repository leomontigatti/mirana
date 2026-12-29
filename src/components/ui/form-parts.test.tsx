// @vitest-environment jsdom
import "#/test-support/jsdom.ts";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { expect, test, vi } from "vite-plus/test";

import { Checkbox, CheckboxGroup } from "#/components/ui/checkbox.tsx";
import { Combobox, MultiCombobox } from "#/components/ui/combobox.tsx";
import { DateInput, TimeInput } from "#/components/ui/date-time-input.tsx";
import { Field, FieldSet } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { PasswordInput } from "#/components/ui/password-input.tsx";
import { PhoneInput } from "#/components/ui/phone-input.tsx";
import { Select } from "#/components/ui/select.tsx";

const typeInto = (box: HTMLElement, value: string) => fireEvent.input(box, { target: { value } });

/** A control with its value held, as a form holds it. */
function Held<Value>(props: {
  start: Value;
  onChange?: (value: Value) => void;
  children: (value: Value, change: (value: Value) => void) => React.ReactNode;
}) {
  const [value, setValue] = useState(props.start);
  return props.children(value, (next) => {
    setValue(next);
    props.onChange?.(next);
  });
}

const describedBy = (control: HTMLElement) =>
  (control.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .map((id) => document.querySelector(`[id="${id}"]`)?.textContent)
    .join(" ");

test("a field names its control, and describes it with its hint, its warning and its problem", async () => {
  render(
    <Field label="Nombre" hint="Como en el DNI." warning="Ana ya existe." problem="Es obligatorio.">
      <Input />
    </Field>,
  );
  const box = screen.getByRole("textbox", { name: "Nombre" });
  expect(box).toHaveProperty("required", true);
  await waitFor(() => expect(box.getAttribute("aria-invalid")).toBe("true"));
  expect(describedBy(box)).toContain("Como en el DNI.");
  expect(describedBy(box)).toContain("Ana ya existe.");
  expect(describedBy(box)).toContain("Es obligatorio.");
});

test("an optional field says so, and its control is not required", () => {
  render(
    <Field label="Email" optional>
      <Input />
    </Field>,
  );
  expect(screen.getByText("Opcional")).toBeTruthy();
  const box = screen.getByRole("textbox", { name: "Email" });
  expect(box).toHaveProperty("required", false);
  expect(box.getAttribute("aria-invalid")).not.toBe("true");
});

const conditions = [
  { value: "", label: "Sin condición" },
  { value: "exempt", label: "Exento" },
];

test("a select shows its choice, an empty one included, and reports the next", async () => {
  const onChange = vi.fn<(value: string) => void>();
  render(
    <Field label="Condición" optional>
      <Held start="" onChange={onChange}>
        {(value, change) => <Select options={conditions} value={value} onValueChange={change} />}
      </Held>
    </Field>,
  );
  const box = screen.getByRole("combobox", { name: /Condición/ });
  expect(box.textContent).toBe("Sin condición");
  fireEvent.click(box);
  fireEvent.click(await screen.findByRole("option", { name: "Exento" }));
  expect(onChange).toHaveBeenLastCalledWith("exempt");
  await waitFor(() => expect(box.textContent).toBe("Exento"));
});

test("a caption presses its checkbox, and a group reports its values", () => {
  const onChecked = vi.fn<(checked: boolean) => void>();
  const onGroup = vi.fn<(value: string[]) => void>();
  render(
    <>
      <Checkbox onCheckedChange={onChecked}>Avisarle por mensaje</Checkbox>
      <FieldSet legend="Días">
        <CheckboxGroup defaultValue={["mon"]} onValueChange={(value) => onGroup(value)}>
          <Checkbox value="mon">Lunes</Checkbox>
          <Checkbox value="tue">Martes</Checkbox>
        </CheckboxGroup>
      </FieldSet>
    </>,
  );
  fireEvent.click(screen.getByText("Avisarle por mensaje"));
  expect(onChecked).toHaveBeenCalledWith(true);
  const days = screen.getByRole("group", { name: "Días" });
  fireEvent.click(within(days).getByRole("checkbox", { name: "Martes" }));
  expect(onGroup).toHaveBeenCalledWith(["mon", "tue"]);
});

const people = [
  { value: "1", label: "Ana Núñez", detail: "351 555-1234" },
  { value: "2", label: "Beto Paz", detail: null },
];

function People(props: {
  onChange?: (value: string | null) => void;
  onCreate?: (typed: string) => void;
}) {
  return (
    <Field label="Cliente">
      <Held<string | null> start={null} onChange={props.onChange}>
        {(value, change) => (
          <Combobox
            options={people}
            value={value}
            onValueChange={change}
            onCreate={props.onCreate}
            emptyText="Ningún cliente coincide."
          />
        )}
      </Held>
    </Field>
  );
}

test("a combobox finds a record by name or phone, holds its name, and lets it go", async () => {
  const onChange = vi.fn<(value: string | null) => void>();
  render(<People onChange={onChange} />);
  const box = screen.getByRole("combobox", { name: "Cliente" });
  typeInto(box, "nunez");
  await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(1));
  typeInto(box, "0351 15 555-1234");
  await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(1));
  fireEvent.click(screen.getByRole("option", { name: /Ana/ }));
  expect(onChange).toHaveBeenLastCalledWith("1");
  await waitFor(() => expect(box).toHaveProperty("value", "Ana Núñez"));
  fireEvent.click(screen.getByRole("button", { name: "Quitar lo elegido" }));
  expect(onChange).toHaveBeenLastCalledWith(null);
});

test("the create line is there whatever matches, and Enter reaches it with what was typed", async () => {
  const onCreate = vi.fn<(typed: string) => void>();
  const onChange = vi.fn<(value: string | null) => void>();
  render(<People onChange={onChange} onCreate={onCreate} />);
  const box = screen.getByRole("combobox", { name: "Cliente" });
  typeInto(box, "Ana Núñez");
  expect(await screen.findByRole("option", { name: /Crear uno nuevo/ })).toBeTruthy();
  typeInto(box, "Carla");
  expect(await screen.findByText("Ningún cliente coincide.")).toBeTruthy();
  fireEvent.keyDown(box, { key: "ArrowDown" });
  fireEvent.keyDown(box, { key: "Enter" });
  await waitFor(() => expect(onCreate).toHaveBeenCalledWith("Carla"));
  expect(onChange).not.toHaveBeenCalled();
});

test("a server's answers show whole, and the record picked keeps its name without being one", async () => {
  const onSearch = vi.fn<(query: string) => void>();
  const search = (options: typeof people | undefined, failure: string | null = null) => (
    <Combobox
      aria-label="Paciente"
      options={options}
      failure={failure}
      value="9"
      valueLabel="Zoe Luna"
      onValueChange={vi.fn()}
      onSearch={onSearch}
      emptyText="Ninguno coincide."
    />
  );
  const { rerender } = render(search(undefined));
  const box = screen.getByRole("combobox", { name: "Paciente" });
  expect(box).toHaveProperty("value", "Zoe Luna");
  typeInto(box, "xyz");
  expect(onSearch).toHaveBeenLastCalledWith("xyz");
  expect(await screen.findByText("Buscando…")).toBeTruthy();
  rerender(search(people));
  expect(await screen.findAllByRole("option")).toHaveLength(2);
  rerender(search([]));
  expect(await screen.findByText("Ninguno coincide.")).toBeTruthy();
  rerender(search(undefined, "No pudimos buscar."));
  expect(await screen.findByText("No pudimos buscar.")).toBeTruthy();
});

test("several picks are chips in the options' order, each removed by its button", async () => {
  const onChange = vi.fn<(value: string[]) => void>();
  render(
    <Field label="Clientes">
      <Held start={["2"]} onChange={onChange}>
        {(value, change) => (
          <MultiCombobox
            options={people}
            value={value}
            onValueChange={change}
            emptyText="Ninguno coincide."
          />
        )}
      </Held>
    </Field>,
  );
  typeInto(screen.getByRole("combobox", { name: "Clientes" }), "ana");
  fireEvent.click(await screen.findByRole("option", { name: /Ana/ }));
  expect(onChange).toHaveBeenLastCalledWith(["1", "2"]);
  fireEvent.click(screen.getByRole("button", { name: "Quitar Beto Paz" }));
  expect(onChange).toHaveBeenLastCalledWith(["1"]);
});

test("a pick that left the options stays picked when another is added", async () => {
  const onChange = vi.fn<(value: string[]) => void>();
  render(
    <MultiCombobox
      aria-label="Clientes"
      options={people}
      value={["archived"]}
      onValueChange={onChange}
      emptyText="Ninguno coincide."
    />,
  );
  typeInto(screen.getByRole("combobox", { name: "Clientes" }), "ana");
  fireEvent.click(await screen.findByRole("option", { name: /Ana/ }));
  expect(onChange).toHaveBeenLastCalledWith(["archived", "1"]);
});

test("the box names the record the form holds, after a pick it refused and after a rename", async () => {
  const held = (options: typeof people) => (
    <Combobox
      aria-label="Cliente"
      options={options}
      value="1"
      onValueChange={vi.fn()}
      emptyText="Ninguno coincide."
    />
  );
  const { rerender } = render(held(people));
  const box = screen.getByRole("combobox", { name: "Cliente" });
  for (const typed of ["beto", "Beto Paz"]) {
    typeInto(box, typed);
    fireEvent.click(await screen.findByRole("option", { name: /Beto/ }));
    await waitFor(() => expect(box).toHaveProperty("value", "Ana Núñez"));
  }
  typeInto(box, "Ana");
  typeInto(box, "Ana Núñez");
  fireEvent.click(await screen.findByRole("option", { name: /Ana/ }));
  rerender(held([{ value: "1", label: "Ana Ruiz", detail: "" }]));
  await waitFor(() => expect(box).toHaveProperty("value", "Ana Ruiz"));
  rerender(held([{ value: "3", label: "Caro Gil", detail: "" }]));
  await waitFor(() => expect(box).toHaveProperty("value", "Ana Ruiz"));
});

test("a date is typed day first or picked, and one that does not exist stays as typed", async () => {
  const onChange = vi.fn<(value: string) => void>();
  render(
    <Field label="Fecha">
      <Held start="" onChange={onChange}>
        {(value, change) => <DateInput value={value} onValueChange={change} />}
      </Held>
    </Field>,
  );
  const box = screen.getByRole("textbox", { name: "Fecha" });
  typeInto(box, "31022026");
  expect(onChange).toHaveBeenLastCalledWith("31/02/2026");
  fireEvent.blur(box);
  expect(box).toHaveProperty("value", "31/02/2026");
  typeInto(box, "5/3/2026");
  expect(onChange).toHaveBeenLastCalledWith("2026-03-05");
  fireEvent.click(screen.getByRole("button", { name: "Elegir en el calendario" }));
  const chosen = await screen.findByRole("gridcell", { name: /5 de marzo/, selected: true });
  fireEvent.click(within(chosen.closest("table") ?? chosen).getByText("12"));
  expect(onChange).toHaveBeenLastCalledWith("2026-03-12");
  await waitFor(() => expect(box).toHaveProperty("value", "12/03/2026"));
});

test("a time is typed on a 24-hour clock", () => {
  const onChange = vi.fn<(value: string) => void>();
  render(
    <Field label="Hora">
      <Held start="" onChange={onChange}>
        {(value, change) => <TimeInput value={value} onValueChange={change} />}
      </Held>
    </Field>,
  );
  const box = screen.getByRole("textbox", { name: "Hora" });
  typeInto(box, "9:30");
  expect(onChange).toHaveBeenLastCalledWith("09:30");
  typeInto(box, "2575");
  expect(onChange).toHaveBeenLastCalledWith("25:75");
});

test("a phone the form does not take leaves the one it holds in the box", () => {
  render(<PhoneInput aria-label="Teléfono" value="3515551234" onValueChange={vi.fn()} />);
  const box = screen.getByRole("textbox", { name: "Teléfono" });
  typeInto(box, "341 5551234");
  expect(box).toHaveProperty("value", "3515551234");
});

test("a phone takes a pasted number as its ten digits, and a foreign one cannot change", () => {
  const onChange = vi.fn<(value: string) => void>();
  const phone = (start: string) => (
    <Field label="Teléfono" key={start}>
      <Held start={start} onChange={onChange}>
        {(value, change) => <PhoneInput value={value} onValueChange={change} />}
      </Held>
    </Field>
  );
  const { rerender } = render(phone(""));
  typeInto(screen.getByRole("textbox", { name: "Teléfono" }), "+54 9 351 555-1234");
  expect(onChange).toHaveBeenLastCalledWith("3515551234");
  const box = screen.getByRole<HTMLInputElement>("textbox", { name: "Teléfono" });
  box.value = "351 5551234";
  box.setSelectionRange(4, 4);
  fireEvent.input(box);
  expect([box.value, box.selectionStart]).toEqual(["3515551234", 3]);
  rerender(phone("+59899123456"));
  const foreign = screen.getByRole("textbox", { name: "Teléfono" });
  expect(foreign).toHaveProperty("value", "+59899123456");
  expect(foreign).toHaveProperty("readOnly", true);
});

test("a password takes its field's name, hides what is typed, and shows it on asking", async () => {
  const onValueChange = vi.fn();
  render(
    <Field label="Contraseña nueva" problem="Es muy corta.">
      <PasswordInput value="secreta" onValueChange={onValueChange} autoComplete="new-password" />
    </Field>,
  );
  const box = screen.getByLabelText<HTMLInputElement>("Contraseña nueva");
  expect(box.type).toBe("password");
  expect(box.required).toBe(true);
  await waitFor(() => expect(box.getAttribute("aria-invalid")).toBe("true"));

  const eye = screen.getByRole("button", { name: "Mostrar contraseña", pressed: false });
  fireEvent.click(eye);
  expect(box.type).toBe("text");
  expect(eye.getAttribute("aria-pressed")).toBe("true");

  typeInto(box, "otra");
  expect(onValueChange).toHaveBeenCalledWith("otra");
});

test("a password with a name is read from its form", () => {
  render(
    <form method="post" noValidate aria-label="Ingreso">
      <Field label="Contraseña">
        <PasswordInput name="password" autoComplete="current-password" />
      </Field>
    </form>,
  );
  typeInto(screen.getByLabelText("Contraseña"), "secreta");
  const form = screen.getByRole<HTMLFormElement>("form", { name: "Ingreso" });
  expect(new FormData(form).get("password")).toBe("secreta");
});
