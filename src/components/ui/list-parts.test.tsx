// @vitest-environment jsdom
import "#/test-support/jsdom.ts";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { TagIcon, UsersIcon } from "lucide-react";
import { useState } from "react";
import { expect, test, vi } from "vite-plus/test";

import { Alert, AlertTitle } from "#/components/ui/alert.tsx";
import { Badge } from "#/components/ui/badge.tsx";
import { DataTable } from "#/components/ui/data-table.tsx";
import type { Column } from "#/components/ui/data-table.tsx";
import { EmptyState } from "#/components/ui/empty-state.tsx";
import { Facts } from "#/components/ui/facts.tsx";
import { FilterButton } from "#/components/ui/filter-button.tsx";
import { RecordRow, RecordRows } from "#/components/ui/record-row.tsx";
import { SearchInput } from "#/components/ui/search-input.tsx";
import { optionsOf, useList } from "#/components/ui/use-list.ts";
import type { Filter } from "#/components/ui/use-list.ts";

interface Person {
  id: string;
  name: string;
  phone: string;
  city: string;
}

const person = (name: string, phone = "+5493515551234", city = "Córdoba"): Person => ({
  id: name,
  name,
  phone,
  city,
});

const columns: Column<Person>[] = [
  {
    id: "name",
    header: "Nombre",
    sortBy: ({ name }) => name,
    cell: ({ name }) => name,
    badge: ({ city }) => city === "" && <Badge variant="warning">Incompleto</Badge>,
  },
  { id: "phone", header: "Teléfono", cell: ({ phone }) => phone },
];

function People({ rows }: { rows: Person[] }) {
  const list = useList({
    rows,
    columns,
    search: {
      label: "Buscar persona",
      placeholder: "Buscar por nombre o teléfono",
      of: ({ name, phone }) => [name, phone],
    },
    filters: [
      {
        id: "city",
        label: "Ciudad",
        icon: TagIcon,
        options: optionsOf(rows.map(({ city }) => ({ value: city, label: city }))),
        holds: ({ city }, value) => city === value,
      },
    ],
  });
  return (
    <DataTable
      icon={UsersIcon}
      columns={columns}
      {...list}
      empty={<EmptyState icon={UsersIcon} title="Sin personas" description="Todavía no hay." />}
    />
  );
}

const press = (name: RegExp | string) => fireEvent.click(screen.getByRole("button", { name }));
const search = (value: string) =>
  fireEvent.input(screen.getByRole("textbox", { name: "Buscar persona" }), { target: { value } });
const names = () =>
  screen
    .getAllByRole("row")
    .slice(1)
    .map((row) => within(row).getAllByRole("cell")[0]?.textContent);

test("a list is searched by any of its texts, and says when nothing matches", () => {
  render(
    <People
      rows={[
        person("Ana Gómez"),
        person("Beto", "+5491155550000"),
        person("Celia", "+5492975231234"),
      ]}
    />,
  );

  search("gomez");
  expect(names()).toEqual(["Ana Gómez"]);
  search("011 15 5555-0000");
  expect(names()).toEqual(["Beto"]);

  search("+54 (9) 351");
  expect(names()).toEqual(["Ana Gómez"]);

  search("+297 523 1234");
  expect(screen.getByText("Sin resultados")).toBeTruthy();

  search("nadie");
  expect(screen.getByText("Sin resultados")).toBeTruthy();
  expect(screen.getByText("0 registros")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Filtrar por Ciudad" })).toBeTruthy();

  press("Borrar búsqueda");
  expect(names()).toEqual(["Ana Gómez", "Beto", "Celia"]);
  expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Buscar persona" }));
});

test("a header sorts up, down, then gives the list its own order back", () => {
  render(<People rows={[person("Ñata"), person("ana"), person("Zoe"), person("Óscar")]} />);
  const header = screen.getByRole("columnheader", { name: "Nombre" });

  press("Nombre");
  expect(names()).toEqual(["ana", "Ñata", "Óscar", "Zoe"]);
  expect(header.getAttribute("aria-sort")).toBe("ascending");
  press("Nombre");
  expect(names()).toEqual(["Zoe", "Óscar", "Ñata", "ana"]);
  press("Nombre");
  expect(names()).toEqual(["Ñata", "ana", "Zoe", "Óscar"]);
  expect(header.getAttribute("aria-sort")).toBeNull();

  expect(screen.queryByRole("button", { name: "Teléfono" })).toBeNull();
});

test("the footer counts the rows shown of those that match, page by page", () => {
  const { rerender } = render(
    <People rows={Array.from({ length: 30 }, (_, index) => person(`Persona ${index + 1}`))} />,
  );
  expect(screen.getByText("25 de 30 registros")).toBeTruthy();
  expect(screen.getByText("Página 1 de 2")).toBeTruthy();

  press("Siguiente");
  expect(screen.getByText("5 de 30 registros")).toBeTruthy();

  rerender(<People rows={[person("Ana")]} />);
  expect(names()).toEqual(["Ana"]);
  expect(screen.getByText("1 de 1 registro")).toBeTruthy();
  expect(screen.queryByText(/Página/)).toBeNull();
});

test("rows that leave and come back do not move the page again", () => {
  const many = Array.from({ length: 26 }, (_, index) => person(`Persona ${index + 1}`));
  const { rerender } = render(<People rows={many} />);
  press("Siguiente");
  rerender(<People rows={many.slice(0, 25)} />);
  rerender(<People rows={many} />);
  expect(screen.getByText("Página 1 de 2")).toBeTruthy();
});

test("a filter whose value is gone leaves the page as it was", async () => {
  const from = (city: string) =>
    Array.from({ length: 26 }, (_, index) => person(`Persona ${index + 1}`, "", city));
  const { rerender } = render(<People rows={from("Rosario")} />);
  press("Filtrar por Ciudad");
  fireEvent.click(await screen.findByRole("option", { name: "Rosario" }));
  await waitFor(() => screen.getByRole("button", { name: "Filtrar por Ciudad: Rosario" }));
  press("Siguiente");

  rerender(<People rows={from("Salta")} />);
  expect(screen.getByRole("button", { name: "Filtrar por Ciudad" })).toBeTruthy();
  expect(screen.getByText("Página 2 de 2")).toBeTruthy();
});

test("a badge stands beside the name of the row it belongs to", () => {
  render(<People rows={[person("Ana"), person("Beto", "", "")]} />);
  expect(names()).toEqual(["Ana", "BetoIncompleto"]);
});

test("a list with no records shows its own empty state alone", () => {
  render(<People rows={[]} />);
  expect(screen.getByText("Sin personas")).toBeTruthy();
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(screen.queryByText(/registro/)).toBeNull();
});

test("a filter narrows the list, shows its value, and is cleared from its panel", async () => {
  render(<People rows={[person("Ana"), person("Beto", "", "Rosario")]} />);

  press("Filtrar por Ciudad");
  fireEvent.click(await screen.findByRole("option", { name: "Rosario" }));
  await waitFor(() => expect(names()).toEqual(["Beto"]));

  press("Filtrar por Ciudad: Rosario");
  fireEvent.click(await screen.findByRole("option", { name: "Rosario", selected: true }));
  await waitFor(() => expect(screen.queryByRole("option")).toBeNull());
  expect(names()).toEqual(["Beto"]);

  press("Filtrar por Ciudad: Rosario");
  fireEvent.click(await screen.findByRole("button", { name: "Limpiar filtro" }));
  await waitFor(() => expect(names()).toEqual(["Ana", "Beto"]));
});

const onPick = vi.fn<(value: string | null) => void>();
const filterOf = (count: number, required = false) => (
  <FilterButton
    label="Mes"
    icon={TagIcon}
    options={Array.from({ length: count }, (_, index) => ({
      value: String(index),
      label: `Mes ${index + 1}`,
    }))}
    value="0"
    required={required}
    onPick={onPick}
  />
);

test("a filter that hides while it is off shows the rest once picked", async () => {
  const hidden: Filter<Person>[] = [
    {
      id: "far",
      label: "Lejos",
      icon: TagIcon,
      options: [{ value: "included", label: "Incluidos" }],
      holds: () => true,
      holdsWhenOff: ({ city }) => city === "Córdoba",
    },
  ];
  function Near() {
    const rows = [person("Ana"), person("Bea", undefined, "Salta")];
    return (
      <DataTable
        icon={UsersIcon}
        columns={columns}
        {...useList({ rows, columns, filters: hidden })}
      />
    );
  }
  render(<Near />);
  expect(names()).toHaveLength(1);
  press("Filtrar por Lejos");
  fireEvent.click(await screen.findByRole("option", { name: "Incluidos" }));
  expect(names()).toHaveLength(2);
});

test("while a server searches, the list says nothing of what it finds", () => {
  const asking = { icon: UsersIcon, columns, rows: [], isEmpty: false };
  const { rerender } = render(<DataTable {...asking} instead={null} />);
  expect(screen.queryByText("Sin resultados")).toBeNull();
  rerender(<DataTable {...asking} instead="No pudimos buscar." />);
  expect(screen.getByText("No pudimos buscar.")).toBeTruthy();
  expect(screen.queryByText("Sin resultados")).toBeNull();
  rerender(<DataTable {...asking} />);
  expect(screen.getByText("Sin resultados")).toBeTruthy();
});

test("a filter has a search box past seven values", async () => {
  const { unmount } = render(filterOf(7));
  press(/Mes/);
  expect(await screen.findAllByRole("option")).toHaveLength(7);
  expect(screen.queryByRole("textbox")).toBeNull();
  unmount();

  render(filterOf(8));
  press(/Mes/);
  fireEvent.input(await screen.findByRole("textbox", { name: "Buscar mes" }), {
    target: { value: "8" },
  });
  expect(screen.getAllByRole("option")).toHaveLength(1);

  fireEvent.keyDown(screen.getByRole("textbox"), { key: "ArrowDown" });
  expect(document.activeElement).toBe(screen.getByRole("option", { name: "Mes 8" }));
  fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" });
  expect(onPick).toHaveBeenCalledExactlyOnceWith("7");
});

test("the chosen value again, from the search box, is not a new pick", async () => {
  onPick.mockClear();
  render(filterOf(8));
  press(/Mes/);
  const box = await screen.findByRole("textbox", { name: "Buscar mes" });
  fireEvent.input(box, { target: { value: "Mes 1" } });
  fireEvent.keyDown(box, { key: "Enter" });
  await waitFor(() => expect(screen.queryByRole("textbox")).toBeNull());
  expect(onPick).not.toHaveBeenCalled();
});

test("a filter that must hold a value has nothing to clear it", async () => {
  render(filterOf(2, true));
  press(/Mes/);
  await screen.findAllByRole("option");
  expect(screen.queryByRole("button", { name: "Limpiar filtro" })).toBeNull();
});

test("a search box says it is searching", () => {
  render(
    <SearchInput isSearching label="Buscar" placeholder="Buscar" value="a" onChange={() => {}} />,
  );
  expect(screen.getByRole("img", { name: "Buscando" })).toBeTruthy();
});

test("a fact that is not known says so in place of its value", () => {
  render(
    <Facts
      facts={[
        { label: "Email", value: null },
        { label: "Vehículo", value: null, missing: "Ninguno" },
        { label: "CUIT", value: "20123456780" },
      ]}
    />,
  );
  expect(screen.getAllByRole("definition").map(({ textContent }) => textContent)).toEqual([
    "Sin cargar",
    "Ninguno",
    "20123456780",
  ]);
});

test("a record's row opens it by its name, and its action does something else", () => {
  function Linked() {
    const [did, setDid] = useState("nada");
    return (
      <RecordRows>
        <RecordRow
          title="Ana"
          description={did}
          onOpen={() => setDid("abierta")}
          action={
            <button type="button" onClick={() => setDid("desvinculada")}>
              Desvincular
            </button>
          }
        />
      </RecordRows>
    );
  }
  render(<Linked />);
  press("Ana");
  expect(screen.getByText("abierta")).toBeTruthy();
  press("Desvincular");
  expect(screen.getByText("desvinculada")).toBeTruthy();
});

test("an alert is read out as it appears", () => {
  render(
    <Alert variant="warning">
      <AlertTitle>Cliente incompleto</AlertTitle>
    </Alert>,
  );
  expect(screen.getByRole("alert").textContent).toBe("Cliente incompleto");
});
