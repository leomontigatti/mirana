import { describe, expect, it } from "vite-plus/test";

import { lintProbes, text } from "./lint.test-support.ts";

// The `ui` rules every project shares (scripts/oxlint-ui-rules.mjs). A project's own
// rules may judge a probe too, so each test reads the findings of its rule alone.

const { probe, lint } = lintProbes("shared-ui");

const codes = (...files: string[]) => lint(...files).map((d) => d.code);

// The one type-aware `vp lint` runs inside the first test, slower cold.
describe("shared UI lint rules", { timeout: 30_000 }, () => {
  const uncontrolledProbe = probe(
    "uncontrolled.tsx",
    `import { Input } from "#/components/ui/input.tsx";\n\nexport const Name = () => <Input defaultValue="Ana" />;\n`,
  );

  it("reject an uncontrolled input: a form's values live in useAppForm", () => {
    const found = lint(uncontrolledProbe).filter((d) => d.code.includes("no-uncontrolled-input"));

    expect(found).toHaveLength(1);
    expect(found.map(text).join()).toContain("useAppForm");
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
    `export const Forms = () => (\n  <>\n    <form method="post" noValidate />\n    <form method={"post"} noValidate={true} />\n  </>\n);\n`,
  );

  it("allow a form that posts and turns the browser's validation off", () => {
    expect(codes(formPostsProbe).filter((code) => code.includes("require-"))).toEqual([]);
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
    `import { InputGroupInput } from "#/components/ui/input-group.tsx";
import { Input } from "#/components/ui/input.tsx";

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
    const found = lint(nativeDateProbe).filter((d) => d.code.includes("no-native-date-input"));

    expect(found.map((d) => d.labels[0]?.span.line)).toEqual([8, 9, 10, 12]);
    expect(found.map(text).join("\n")).toMatch(/DateField[^]*TimeField/);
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

  const dialog = `import { Dialog, DialogContent, DialogTitle } from "#/components/ui/dialog.tsx";\n\n`;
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
});
