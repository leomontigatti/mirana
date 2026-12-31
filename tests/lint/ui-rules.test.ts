import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vite-plus/test";

import { lintProbes, text } from "./lint.test-support.ts";

// The style guide's rules that a machine can judge: `@shadcn/lint`'s rules and
// the repo's own `ui` plugin (scripts/oxlint-ui-plugin.mjs).

const { probe, probeAt, existing, lint } = lintProbes("ui");

const codes = (...files: string[]) => lint(...files).map((d) => d.code);

// A rule of its own: `<form>` is its own finding in the probes about something else.
const besidesRawForm = (found: string[]) => found.filter((code) => code !== "ui(no-raw-form)");

const button = `import { Button } from "#/components/shadcn/button.tsx";\n\n`;
const alert = `import { Alert, AlertDescription, AlertTitle } from "#/components/shadcn/alert.tsx";\n\n`;

// The one type-aware `vp lint` runs inside the first test, slower cold.
describe("UI lint rules", { timeout: 30_000 }, () => {
  const restyleProbe = probe(
    "restyle.tsx",
    `${button}export const Save = () => <Button className="p-4 rounded-full">Guardar</Button>;\n`,
  );

  it("reject restyling a ui component, and point at the style guide", () => {
    const found = lint(restyleProbe).filter((d) => d.code.includes("no-restyle"));

    expect(found.length).toBeGreaterThan(0);
    expect(found.map(text).join()).toContain("style-guide.md");
  });

  const titleProbe = probe("title.tsx", `export const Title = () => <h1>Sedes</h1>;\n`);

  it("reject a raw page title", () => {
    expect(codes(titleProbe).filter((code) => code.includes("no-raw-page-title")).length).toBe(1);
  });

  const bareLabelProbe = probe(
    "bare-label.tsx",
    `import { Label } from "#/components/shadcn/label.tsx";\n\nexport const Name = () => <Label htmlFor="name">Nombre</Label>;\n`,
  );

  it("reject a bare Label: a field's label comes from Field", () => {
    expect(codes(bareLabelProbe).filter((code) => code.includes("no-bare-label")).length).toBe(1);
  });

  const rawFieldProbe = probe(
    "raw-field.tsx",
    `export const Days = () => (\n  <fieldset>\n    <legend>Días</legend>\n    <label htmlFor="monday">Lunes</label>\n  </fieldset>\n);\n`,
  );

  it("reject a raw label, fieldset or legend", () => {
    expect(codes(rawFieldProbe).filter((code) => code.includes("no-raw-form-element")).length).toBe(
      3,
    );
  });

  const rawTableProbe = probe(
    "raw-table.tsx",
    `import { Table } from "#/components/shadcn/table.tsx";\n\nexport const Lists = () => (\n  <>\n    <Table />\n    <table />\n  </>\n);\n`,
  );

  it("reject a table outside DataTable, and say where the list belongs", () => {
    const found = lint(rawTableProbe).filter((d) => d.code.includes("no-raw-table"));

    expect(found).toHaveLength(2);
    expect(found.map(text).join()).toContain("DataTable");
  });

  const rawEmptyProbe = probe(
    "raw-empty.tsx",
    `import { Empty, EmptyTitle } from "#/components/shadcn/empty.tsx";\n\nexport const Nothing = () => (\n  <Empty>\n    <EmptyTitle>Nada</EmptyTitle>\n  </Empty>\n);\n`,
  );

  it("reject an empty state outside EmptyState, and say where it belongs", () => {
    const found = lint(rawEmptyProbe).filter((d) => d.code.includes("no-raw-empty"));

    expect(found).toHaveLength(1);
    expect(found.map(text).join()).toContain("EmptyState");
  });

  const rawFormProbe = probe("raw-form.tsx", `export const Inline = () => <form noValidate />;\n`);

  it("reject a form outside FormPage, and say where it belongs", () => {
    const found = lint(rawFormProbe).filter((d) => d.code.includes("no-raw-form"));

    expect(found.filter((d) => !d.code.includes("no-raw-form-element"))).toHaveLength(1);
    expect(found.map(text).join()).toContain("FormPage");
  });

  const uncontrolledProbe = probe(
    "uncontrolled.tsx",
    `import { Input } from "#/components/shadcn/input.tsx";\n\nexport const Name = () => <Input defaultValue="Ana" />;\n`,
  );

  it("reject an uncontrolled input: a form's values live in useAppForm", () => {
    const found = lint(uncontrolledProbe).filter((d) => d.code.includes("no-uncontrolled-input"));

    expect(found).toHaveLength(1);
    expect(found.map(text).join()).toContain("useAppForm");
  });

  const layoutProbe = probe(
    "layout.tsx",
    `${button}export const Save = () => <Button className="mt-4 w-full">Guardar</Button>;\n`,
  );

  it("allow layout classes on a ui component", () => {
    expect(codes(layoutProbe)).toEqual([]);
  });

  const card = `import { CardContent } from "#/components/shadcn/card.tsx";\n\n`;
  const gap = probe(
    "card-gap.tsx",
    `${card}export const Body = () => <CardContent className="flex flex-col gap-4" />;\n`,
  );
  const padding = probe(
    "card-padding.tsx",
    `${card}export const Body = () => <CardContent className="p-8" />;\n`,
  );

  it("let a card's content lay out its children, but not change its padding", () => {
    expect(codes(gap)).toEqual([]);
    expect(codes(padding).join()).toContain("no-restyle");
  });

  const offThemeProbe = probe(
    "off-theme.tsx",
    `export const Box = () => (\n  <>\n    <div className="bg-red-500" />\n    <div className="p-[13px]" />\n    <div style={{ color: "red" }} />\n  </>\n);\n`,
  );

  it("reject palette colours, arbitrary values and inline styles", () => {
    const found = codes(offThemeProbe).join();

    expect(found).toContain("no-raw-colors");
    expect(found).toContain("no-arbitrary-values");
    expect(found).toContain("no-inline-styles");
  });

  const onThemeProbe = probe(
    "on-theme.tsx",
    `export const Box = () => <div className="bg-muted text-muted-foreground p-4" />;\n`,
  );

  it("allow theme tokens", () => {
    expect(codes(onThemeProbe)).toEqual([]);
  });

  const rawElementsProbe = probe(
    "raw-elements.tsx",
    `export const Form = () => (\n  <form>\n    <input name="email" />\n    <input type="checkbox" name="active" />\n    <select name="office" />\n    <textarea name="notes" />\n    <button type="submit">Guardar</button>\n  </form>\n);\n`,
  );

  it("reject a raw form element outside src/components/shadcn, naming the component to use", () => {
    const found = lint(rawElementsProbe).filter((d) => d.code.includes("no-raw-form-element"));

    expect(found).toHaveLength(5);
    const messages = found.map(text).join("\n");
    for (const component of ["Input", "Checkbox", "Select", "Textarea", "Button"]) {
      expect(messages).toContain(component);
    }
  });

  const rawNestedInRenderProbe = probe(
    "raw-nested-in-render.tsx",
    `${button}export const Back = () => (\n  <Button\n    render={(props) => {\n      const child = <button type="button" />;\n      return <a {...props}>{child}</a>;\n    }}\n  />\n);\n`,
  );

  it("reject a raw element nested inside what a render callback returns", () => {
    expect(codes(rawNestedInRenderProbe)).toEqual(["ui(no-raw-form-element)"]);
  });

  const rawAllowedProbe = probe(
    "raw-allowed.tsx",
    `${button}export const Form = () => (\n  <form method="post" noValidate>\n    <input type="hidden" name="id" value="1" />\n    <input type="file" className="sr-only" />\n    <Button render={<button type="submit" />}>Guardar</Button>\n    <Button render={(props) => <button type="button" {...props} />}>Enviar</Button>\n    <Button\n      render={(props) => {\n        return <button type="button" {...props} />;\n      }}\n    >\n      Volver\n    </Button>\n    <Button\n      render={(props) => {\n        if (props.className) return <button type="button" {...props} />;\n        return <a {...props} />;\n      }}\n    >\n      Ir\n    </Button>\n  </form>\n);\n`,
  );

  it("allow a raw element that has no look: hidden, visually hidden, or rendered by a ui component", () => {
    expect(besidesRawForm(codes(rawAllowedProbe))).toEqual([]);
  });

  const formValidatesProbe = probe(
    "form-validates.tsx",
    `export const Forms = () => (\n  <>\n    <form />\n    <form noValidate={false} />\n  </>\n);\n`,
  );

  it("reject a form that lets the browser validate, and say why", () => {
    const found = lint(formValidatesProbe).filter((d) => d.code.includes("require-no-validate"));

    expect(found).toHaveLength(2);
    expect(found.map(text).join()).toContain("Spanish");
  });

  const formNoValidateProbe = probe(
    "form-no-validate.tsx",
    `export const Forms = () => (\n  <>\n    <form method="post" noValidate />\n    <form method="post" noValidate={true} />\n  </>\n);\n`,
  );

  it("allow a form that turns the browser's validation off", () => {
    expect(besidesRawForm(codes(formNoValidateProbe))).toEqual([]);
  });

  const formGetsProbe = probe(
    "form-gets.tsx",
    `export const Forms = () => (\n  <>\n    <form noValidate />\n    <form method="get" noValidate />\n  </>\n);\n`,
  );

  it("reject a form a native submit would send as a GET", () => {
    const found = lint(formGetsProbe).filter((d) => d.code.includes("require-post-method"));

    expect(found).toHaveLength(2);
  });

  const formPostsProbe = probe(
    "form-posts.tsx",
    `export const Forms = () => (\n  <>\n    <form method="post" noValidate />\n    <form method={"post"} noValidate />\n  </>\n);\n`,
  );

  it("allow a form that posts", () => {
    expect(besidesRawForm(codes(formPostsProbe))).toEqual([]);
  });

  const alertPartsProbe = probe(
    "alert-parts.tsx",
    `${alert}export const Notices = () => (\n  <>\n    <Alert variant="info">\n      <AlertDescription>Sin título.</AlertDescription>\n    </Alert>\n    <Alert variant="info">\n      <AlertTitle>Sin descripción</AlertTitle>\n    </Alert>\n  </>\n);\n`,
  );

  it("reject an alert without a title or a description, and say what each is for", () => {
    const found = lint(alertPartsProbe).filter((d) => d.code.includes("alert-structure"));

    expect(found).toHaveLength(2);
  });

  const alertUnstructuredProbe = probe(
    "alert-unstructured.tsx",
    `import { Alert, AlertAction, AlertTitle } from "#/components/shadcn/alert.tsx";\n\nexport const Notices = () => (\n  <>\n    <Alert variant="info">Texto</Alert>\n    <Alert variant="info">\n      <p>Texto</p>\n    </Alert>\n    <Alert variant="info">\n      <AlertTitle>Título</AlertTitle>\n      <AlertAction />\n    </Alert>\n  </>\n);\n`,
  );

  it("reject an alert of plain text or raw elements, beside an action too", () => {
    const found = lint(alertUnstructuredProbe).filter((d) => d.code.includes("alert-structure"));

    expect(found).toHaveLength(5);
  });

  const alertImportsProbe = probe(
    "alert-imports.tsx",
    `import { Alert as Notice } from "#/components/shadcn/alert.tsx";\nimport { AlertDescription as Body } from "#/components/shadcn/alert.tsx";\n\nexport const Lacking = () => (\n  <Notice variant="info">\n    <Body>Detalle.</Body>\n  </Notice>\n);\n`,
  );

  it("follow the alert through split and renamed imports", () => {
    const found = lint(alertImportsProbe).filter((d) => d.code.includes("alert-structure"));

    expect(found).toHaveLength(1);
  });

  const alertCompleteProbe = probe(
    "alert-complete.tsx",
    `${alert}export const Notices = ({ body }: { body: React.ReactNode }) => (\n  <>\n    <Alert variant="info">\n      <AlertTitle>Título</AlertTitle>\n      <AlertDescription>Detalle.</AlertDescription>\n    </Alert>\n    <Alert variant="warning">{body}</Alert>\n    <Alert variant="warning">\n      <Wrapper />\n    </Alert>\n    <Alert variant="info">\n      <>\n        <AlertTitle>Título</AlertTitle>\n        <AlertDescription>Detalle.</AlertDescription>\n      </>\n    </Alert>\n  </>\n);\n\nconst Wrapper = () => null;\n`,
  );

  it("allow an alert with both parts, and one whose parts it cannot see", () => {
    expect(codes(alertCompleteProbe)).toEqual([]);
  });

  const dateFormat = (found: string[]) =>
    found.filter((code) => code.includes("no-raw-date-format"));

  const displayPatternsProbe = probe(
    "display-patterns.ts",
    `import { tz } from "@date-fns/tz";\nimport { format, format as write } from "date-fns";\n\nconst zone = { in: tz("UTC") };\nexport const stamp = (at: Date) => format(at, "dd/MM/yyyy HH:mm", zone);\nexport const clock = (at: Date) => write(at, "HH:mm", zone);\nexport const day = (at: Date, long: boolean) => format(at, long ? "EEEE d 'de' MMMM" : \`d/M\`, zone);\n`,
  );

  it("reject a date-fns format a person reads, renamed or in a branch, and point at dates.ts", () => {
    const found = lint(displayPatternsProbe).filter((d) => d.code.includes("no-raw-date-format"));

    expect(found).toHaveLength(4);
    expect(found.map(text).join()).toContain("src/lib/dates.ts");
  });

  const machinePatternsProbe = probe(
    "machine-patterns.ts",
    `import { tz } from "@date-fns/tz";\nimport { format } from "date-fns";\n\nconst zone = { in: tz("UTC") };\nexport const key = (at: Date) => format(at, "yyyy-MM-dd", zone);\nexport const local = (at: Date) => format(at, "yyyy-MM-dd'T'HH:mm", zone);\nexport const minute = (at: Date) => Number(format(at, "m", zone));\nconst own = { format: (at: Date, pattern: string) => pattern + at.getTime() };\nexport const other = (at: Date) => own.format(at, "dd/MM/yyyy");\n`,
  );

  it("allow the machine formats a date is stored or compared in", () => {
    expect(dateFormat(codes(machinePatternsProbe))).toEqual([]);
  });

  const intlProbe = probe(
    "intl-dates.ts",
    `export const short = new Intl.DateTimeFormat("es-AR", { dateStyle: "short", timeZone: "UTC" });\nexport const plain = Intl.DateTimeFormat("es-AR");\nexport const day = (at: Date) => at.toLocaleDateString("es-AR");\nexport const time = (at: Date) => at.toLocaleTimeString("es-AR");\nexport const both = (at: Date) => at.toLocaleString("en-US", { dateStyle: "short" });\nexport const quoted = (at: Date) => at.toLocaleString("en-US", { "timeStyle": "short" });\nexport const count = (n: number) => n.toLocaleString("es-AR", { maximumFractionDigits: 1 });\n`,
  );

  it("reject Intl's date formats and a date's own locale strings, not a number's", () => {
    expect(dateFormat(codes(intlProbe))).toHaveLength(6);
  });

  const zoneCheckProbe = probe(
    "zone-check.ts",
    `export function isZone(value: string) {\n  try {\n    new Intl.DateTimeFormat("en", { timeZone: value });\n    return true;\n  } catch {\n    return false;\n  }\n}\n`,
  );

  it("allow Intl asked only whether a time zone exists", () => {
    expect(dateFormat(codes(zoneCheckProbe))).toEqual([]);
  });

  const rule = (name: string, found: string[]) => found.filter((code) => code.includes(name));

  const statusColumnProbe = probe(
    "status-column.tsx",
    `export const columns = [\n  { id: "name", header: "Nombre" },\n  { id: "status", header: "Estado" },\n];\n`,
  );

  it("reject a `Estado` column: a state is a badge beside the name", () => {
    expect(rule("no-status-column", codes(statusColumnProbe))).toHaveLength(1);
  });

  const badge = `import { Badge } from "#/components/shadcn/badge.tsx";\n\n`;
  const activeBadgeProbe = probe(
    "active-badge.tsx",
    `${badge}export const States = () => (\n  <>\n    <Badge variant="secondary">Archivada</Badge>\n    <Badge variant="secondary">\n      Inactivo\n    </Badge>\n    <Badge variant="warning">Datos incompletos</Badge>\n  </>\n);\n`,
  );

  it("reject a hand-made archived or active state badge, not other badges", () => {
    expect(rule("use-archived-badge", codes(activeBadgeProbe))).toHaveLength(2);
  });

  const createLabelProbe = probe(
    "create-label.tsx",
    `const Page = (props: { creates?: boolean; submitLabel: string }) => props.submitLabel;\n\nexport const Pages = () => (\n  <>\n    <Page creates submitLabel="Guardar" />\n    <Page creates submitLabel="Crear" />\n    <Page creates submitLabel="Crear sede" />\n    <Page submitLabel="Guardar" />\n  </>\n);\n`,
  );

  it("reject a create whose submit button does not name the thing", () => {
    expect(rule("create-names-thing", codes(createLabelProbe))).toHaveLength(2);
  });

  const rawSelectProbe = probe(
    "raw-select.tsx",
    `import { Select, SelectContent, SelectTrigger } from "#/components/shadcn/select.tsx";\n\nexport const Kind = () => (\n  <Select>\n    <SelectTrigger />\n    <SelectContent />\n  </Select>\n);\n`,
  );

  it("reject shadcn's Select outside OptionSelect", () => {
    const found = lint(rawSelectProbe).filter((d) => d.code.includes("use-option-select"));

    expect(found).toHaveLength(1);
    expect(found.map(text).join()).toContain("OptionSelect");
  });

  const motionProbe = probe(
    "motion.tsx",
    `export const panel = "duration-250 ease-house ease-[cubic-bezier(0.22,1,0.36,1)] [transition:opacity_500ms] [transition:opacity_1s] [transition:opacity_200ms_steps(2)] [transition:opacity_200ms_cubic-bezier(0.22,1,0.36,1)] [transition:opacity_200ms_var(--ease-house)] duration-100 ease-in-out data-open:duration-200 ease-linear [transition:transform_200ms,opacity_150ms] [transition:opacity_100ms_ease-out] duration-150 ease-in ease-out [transition:opacity_200ms_linear(0,0.2,1)] [transition:opacity_200ms_LINEAR(0,0.2,1)]";\n`,
  );

  it("reject motion off the scale or an easing of its own, and accept the scale", () => {
    const found = lint(motionProbe).filter((d) => d.code.includes("motion-tokens"));

    expect(found.map(text).map((message) => message.split("`")[1])).toEqual([
      "duration-250",
      "ease-house",
      "ease-[cubic-bezier(0.22,1,0.36,1)]",
      "[transition:opacity_500ms]",
      "[transition:opacity_1s]",
      "[transition:opacity_200ms_steps(2)]",
      "[transition:opacity_200ms_cubic-bezier(0.22,1,0.36,1)]",
      "[transition:opacity_200ms_var(--ease-house)]",
      "[transition:opacity_200ms_linear(0,0.2,1)]",
      "[transition:opacity_200ms_LINEAR(0,0.2,1)]",
    ]);
  });

  const edgeProbe = probe(
    "edge.tsx",
    `export const card = "shadow-2xl ring-foreground/20 hover:shadow-[0_0_0_1px_red] shadow-xl border-input border-border ring-1 ring-foreground/10 shadow-xs shadow-sm shadow-md data-open:shadow-lg shadow-2xs shadow-(--custom) ring-foreground/[0.75] shadow-xl/20 ring-foreground shadow-[0_0_0_1px_var(--sidebar-border)] hover:shadow-[0_0_0_1px_var(--sidebar-accent)] shadow-[0_0_0_1px_var(--border)]";\n`,
  );

  it("reject an edge off the scale, and accept the stock edges", () => {
    const found = lint(edgeProbe).filter((d) => d.code.includes("edge-tokens"));

    expect(found.map(text).map((message) => message.split("`")[1])).toEqual([
      "shadow-2xl",
      "ring-foreground/20",
      "shadow-[0_0_0_1px_red]",
      "shadow-xl",
      "shadow-2xs",
      "shadow-(--custom)",
      "ring-foreground/[0.75]",
      "shadow-xl/20",
      "ring-foreground",
      "shadow-[0_0_0_1px_var(--border)]",
    ]);
  });

  const cursorProbe = probe(
    "cursor.tsx",
    `export const item = "cursor-pointer data-open:cursor-default cursor-not-allowed cursor-text";\n`,
  );

  it("reject a pointer or default cursor set by hand, and keep the others", () => {
    const found = lint(cursorProbe).filter((d) => d.code.includes("no-cursor-class"));

    expect(found.map(text).map((message) => message.split("`")[1])).toEqual([
      "cursor-pointer",
      "cursor-default",
    ]);
  });

  const stateColourProbe = probe(
    "state-colour.tsx",
    `export const notice = "text-warning-foreground bg-info/10 dark:border-success/25 border-l-warning/20 text-destructive-foreground/80 text-destructive bg-destructive bg-warning text-success-foreground-ish";\n`,
  );

  it("reject a state's tint or its text drawn by a screen, and keep its fill and text-destructive", () => {
    const found = lint(stateColourProbe).filter((d) => d.code.includes("state-colours"));

    expect(found.map(text).map((message) => message.split("`")[1])).toEqual([
      "text-warning-foreground",
      "bg-info/10",
      "border-success/25",
      "border-l-warning/20",
      "text-destructive-foreground/80",
    ]);
  });

  const strokeProbe = probe(
    "stroke.tsx",
    `import { ArchiveIcon } from "lucide-react";\n\nexport const Icon = () => <ArchiveIcon strokeWidth={2} />;\n`,
  );

  it("reject an icon that sets its own stroke", () => {
    expect(rule("no-icon-stroke", codes(strokeProbe))).toHaveLength(1);
  });

  // The handler #510 removed from the filter bar, and the listener form of the same thing.
  const keyHandlerProbe = probe(
    "key-handler.tsx",
    `export const List = (props: { move: () => void }) => {
  globalThis.addEventListener("keydown", props.move);
  globalThis.addEventListener("click", props.move);
  return <div onKeyDown={props.move} onClick={props.move} />;
};

export const Spread = (props: { move: () => void }) => {
  addEventListener("keyup", props.move);
  const boxProps = { onKeyUp: props.move, onBlur: props.move };
  return <input {...boxProps} />;
};

export const Without = (props: { onKeyDown?: () => void; onBlur?: () => void }) => {
  const { onKeyDown: _, ...rest } = props;
  return <input {...rest} />;
};
`,
  );

  it("reject a key handler or a key listener of our own, and keep the other events", () => {
    const found = lint(keyHandlerProbe).filter((d) => d.code.includes("no-key-handler"));

    expect(found.map((d) => d.labels[0]?.span.line)).toEqual([2, 4, 8, 9]);
    expect(found.map(text).join()).toContain("coding-standards.md");
  });

  // "\u2014" is the em dash, written as its escape so this file holds none.
  const emDashProbe = probe(
    "em-dash.tsx",
    `// A comment may keep one \u2014 it is not copy.
export const empty = "\u2014";
export const escaped = "\\u2014";
export const sentence = \`Sin turnos \u2014 \${empty}\`;
export const Cell = () => <td title="a \u2014 b">Sin datos \u2014 todavía</td>;
export const Entity = () => <td>&mdash;</td>;
export const hyphen = "lunes-viernes";
`,
  );

  it("reject an em dash in a string, a template or a JSX text, escaped too, and leave comments", () => {
    const found = lint(emDashProbe).filter((d) => d.code.includes("no-em-dash"));

    expect(found.map((d) => d.labels[0]?.span.line)).toEqual([2, 3, 4, 5, 5, 6]);
    expect(found.map(text).join()).toContain("style-guide.md");
  });

  const nativeDateProbe = probe(
    "native-date.tsx",
    `import { InputGroupInput } from "#/components/shadcn/input-group.tsx";
import { Input } from "#/components/shadcn/input.tsx";

const Report = (props: { type: string }) => <p>{props.type}</p>;

export const Fields = (props: { value: string; onChange: () => void }) => (
  <>
    <input type="date" {...props} />
    <input type={"time"} {...props} />
    <Input type="datetime-local" {...props} />
    <Input type="text" {...props} />
    <InputGroupInput type="week" {...props} />
    <Report type="date" />
  </>
);
`,
  );

  it("reject a native date or time input, raw or a ui input, naming DateField and TimeField", () => {
    const found = lint(nativeDateProbe);

    expect(found.map((d) => [d.code, d.labels[0]?.span.line])).toEqual([
      ["ui(no-native-date-input)", 8],
      ["ui(no-native-date-input)", 9],
      ["ui(no-native-date-input)", 10],
      ["ui(no-native-date-input)", 12],
    ]);
    expect(found.map(text).join("\n")).toMatch(/DateField[^]*TimeField/);
    expect(found.map(text).join("\n")).not.toContain("#/components/shadcn");
  });

  const alertDialogProbe = probe(
    "alert-dialog.tsx",
    `import { AlertDialog } from "#/components/shadcn/alert-dialog.tsx";
import { AlertDialogTitle } from "../../../src/components/shadcn/alert-dialog.tsx";

export const parts = [AlertDialog, AlertDialogTitle];
`,
  );

  it("reject the ui AlertDialog outside ConfirmDialog, by its alias or a relative path", () => {
    const found = lint(alertDialogProbe);

    expect(found.map((d) => d.code)).toEqual([
      "eslint(no-restricted-imports)",
      "eslint(no-restricted-imports)",
    ]);
    expect(found.map(text).join()).toContain("ConfirmDialog");
  });

  // The folder whose override lifts the effect ban, which is the same rule.
  const alertDialogInUiProbe = probeAt(
    `src/components/shadcn/lint-probe-${process.pid}-${randomUUID()}.tsx`,
    `import { AlertDialog } from "./alert-dialog.tsx";\n\nexport const Probe = AlertDialog;\n`,
  );

  it("reject the ui AlertDialog from a ui component beside it", () => {
    expect(codes(alertDialogInUiProbe)).toEqual(["eslint(no-restricted-imports)"]);
  });

  const focusProbe = probe(
    "focus.tsx",
    `export const ring = "focus:ring-2 focus-visible:ring-3 group-focus:underline peer-focus/name:bg-muted focus-within:ring-1 sm:focus:outline-none";\n`,
  );

  it("reject a focus style drawn on every click, and keep the keyboard's and a container's", () => {
    const found = lint(focusProbe).filter((d) => d.code.includes("focus-visible"));

    expect(found.map(text).map((message) => message.split("`")[1])).toEqual([
      "focus:ring-2",
      "group-focus:underline",
      "peer-focus/name:bg-muted",
      "sm:focus:outline-none",
    ]);
  });

  const hitSlopProbe = probe(
    "hit-slop.tsx",
    `${button}import { Link } from "@tanstack/react-router";

export const Targets = (props: { go: () => void }) => (
  <>
    <Button className="size-4" />
    <Button size="icon-xs" />
    <Link to="/" className="h-5 w-12">Inicio</Link>
    <div role="button" onClick={props.go} className="size-3" />
    <Button className="relative size-4 after:absolute after:-inset-1" />
    <span className="size-2" />
    <a href="/" className="size-6">Inicio</a>
    <Button className="h-[20px]" />
    <Button className="sm:size-4 size-8" />
    <Button className="size-4 after:-inset-1" />
    <Button className={props.go ? "size-8" : "size-5"} />
    <div role="checkbox" className="relative size-4 after:absolute after:-inset-x-3 after:-inset-y-2" />
    <Button className="relative size-4 after:absolute after:-inset-2 after:pointer-events-none" />
    <Button className="relative size-4 after:absolute after:-inset-1 md:after:hidden" />
    <Button className="relative size-4 after:absolute after:-inset-1 max-md:after:hidden" />
  </>
);
`,
  );

  it("reject a control smaller than 24 px at any width or in any branch, counting what an absolute after: area adds", () => {
    const found = lint(hitSlopProbe).filter((d) => d.code.includes("hit-slop"));

    expect(found.map((d) => d.labels[0]?.span.line)).toEqual([
      7, 9, 10, 14, 15, 16, 17, 19, 20, 21,
    ]);
  });

  const dialog = `import { Dialog, DialogContent, DialogTitle } from "#/components/shadcn/dialog.tsx";\n\n`;
  const exitContentProbe = probe(
    "exit-content.tsx",
    `${dialog}type Picked = { name: string } | null;

export const Cleared = (props: { picked: Picked; error: string | null; close: () => void }) => (
  <Dialog open={props.picked !== null} onOpenChange={props.close}>
    <DialogContent>
      {props.picked && <DialogTitle>{props.picked.name}</DialogTitle>}
      {props.error ? <p>{props.error}</p> : null}
    </DialogContent>
  </Dialog>
);

export const Guarded = (props: { picked: Picked }) => (
  <Dialog open={Boolean(props.picked?.name)}>
    <DialogContent>{props.picked && <DialogTitle>{props.picked.name}</DialogTitle>}</DialogContent>
  </Dialog>
);

export const Flags = (props: { flags: { settings: boolean; help: boolean } }) => (
  <Dialog open={props.flags["settings"]}>
    <DialogContent>{props.flags.help && <DialogTitle>Ayuda</DialogTitle>}</DialogContent>
  </Dialog>
);

export const Keyed = (props: { flags: Record<string, boolean>; picked: string }) => (
  <Dialog open={props.flags[props.picked] ?? false}>
    <DialogContent>{props.picked && <DialogTitle>{props.picked}</DialogTitle>}</DialogContent>
  </Dialog>
);

export const Kept = (props: { open: boolean; shown: Picked }) => (
  <Dialog open={props.open}>
    <DialogContent>{props.shown ? <DialogTitle>{props.shown.name}</DialogTitle> : null}</DialogContent>
  </Dialog>
);
`,
  );

  it("reject a dialog's content shown only while what opens the dialog, what holds it or its key, is set", () => {
    const found = lint(exitContentProbe).filter((d) =>
      d.code.includes("no-conditional-exit-content"),
    );

    expect(found.map((d) => d.labels[0]?.span.line)).toEqual([8, 16, 28]);
  });

  const overlayProbe = probe(
    "conditional-overlay.tsx",
    `${dialog}export const Gated = (props: { on: boolean; wide: boolean; close: () => void }) => (
  <>
    {props.on && <Dialog open onOpenChange={props.close} />}
    {props.on ? (<Dialog defaultOpen />) : null}
    {props.on && <Dialog />}
    {props.wide ? <Dialog open /> : <Dialog open />}
    <Dialog open={props.on} onOpenChange={props.close} />
    {props.on && (<><Dialog open /><p>Abierto</p></>)}
    {props.on && (<><><Dialog open /></><Dialog open /></>)}
    {props.on && (props.wide ? <Dialog open /> : null)}
  </>
);
`,
  );

  it("reject an overlay opened from outside but mounted on a condition, and keep a gated trigger", () => {
    const found = lint(overlayProbe).filter((d) => d.code.includes("no-conditional-overlay"));

    expect(found.map((d) => d.labels[0]?.span.line)).toEqual([5, 6, 10, 11, 11, 12]);
  });

  const tabularProbe = probe(
    "tabular.tsx",
    `export const count = "text-sm tabular-nums md:tabular-nums normal-nums";\n`,
  );

  it("reject digits of one width, at any variant", () => {
    expect(rule("no-tabular-nums", codes(tabularProbe))).toHaveLength(2);
  });

  const appointment = existing("src/routes/_app/agenda/-appointment.tsx");

  it("find no dialog content in the appointment dialog shown on what opens it", () => {
    expect(rule("no-conditional-exit-content", codes(appointment))).toEqual([]);
  });

  const uiComponents = [
    existing("src/components/shadcn/input.tsx"),
    existing("src/components/shadcn/select.tsx"),
    existing("src/components/ui/sidebar.tsx"),
    existing("src/components/shadcn/table.tsx"),
  ];

  it("leave src/components/shadcn alone: its components own the raw elements", () => {
    expect(codes(...uiComponents)).toEqual([]);
  });
});
