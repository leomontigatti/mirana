// The `ui` oxlint JS plugin: the clauses of docs/agents/style-guide.md that a
// machine can judge and `@shadcn/lint` does not. `vite.config.ts` decides which
// files it runs on; its tests are tests/lint/ui-rules.test.ts. The rules every sibling
// project keeps are `sharedUiRules`, from the copy in oxlint-ui-rules.mjs.
//
// - `no-raw-form-element`: a raw form element where a ui component exists.
// - `alert-structure`: an `Alert` without its title and description.
// - `no-raw-page-title`: an `<h1>`, where the breadcrumbs name the page.
// - `no-bare-label`: `Label` where `FieldLabel` belongs.
// - `no-raw-table`: a `<table>` or the ui `Table` where `DataTable` belongs.
// - `no-raw-empty`: the ui `Empty` where `EmptyState` belongs.
// - `no-raw-form`: a `<form>` where `FormPage`, or for an exception `FormDialog`, belongs.
// - `no-status-column`: a list column headed `Estado`.
// - `use-archived-badge`: a `Badge` hand-written as a record's state (`Archivado`, `Activo`…).
// - `create-names-thing`: a create's submit button labelled with a bare verb.
// - `use-option-select`: shadcn's `Select` where `OptionSelect` belongs.
// - `motion-tokens`: a duration off the motion scale, or an easing of its own.
// - `edge-tokens`: an edge off the edge scale: a shadow past `shadow-lg`, a ring of its own.
// - `no-icon-stroke`: an icon that sets its own stroke.
// - `no-cursor-class`: a pointer or default cursor set by a screen.
// - `state-colours`: a state's tint or its text on the tint drawn by a screen.
// - `hit-slop`: a control smaller than 24 px a side (WCAG 2.5.8).
// - `no-tabular-nums`: digits all one width, where numbers are proportional.

import {
  NATIVE_DATE_TYPES,
  attributeValue,
  classRule,
  classWords,
  hasAttribute,
  patternsOf,
  sharedUiRules,
  stringAttribute,
} from "./oxlint-ui-rules.mjs";

const REPLACEMENTS = new Map([
  ["button", "Button"],
  ["fieldset", "FieldSet"],
  ["label", "FieldLabel"],
  ["legend", "FieldLegend"],
  ["select", "Select"],
  ["textarea", "Textarea"],
]);

const INPUT_REPLACEMENTS = new Map([
  ["checkbox", "Checkbox"],
  ["radio", "RadioGroup"],
]);

// The ui component to use instead of the element, or none when it is not a form
// element, is a hidden input, which has no look, or is `no-native-date-input`'s to report.
function replacementFor(openingElement) {
  const element = openingElement.name.name;
  if (element !== "input") return REPLACEMENTS.get(element);
  const type = stringAttribute(openingElement, "type");
  if (type === "hidden" || NATIVE_DATE_TYPES.has(type)) return undefined;
  return INPUT_REPLACEMENTS.get(type) ?? "Input";
}

// What lies between a value and the attribute it is: `{…}`, and a callback that
// returns the value, directly or from a branch.
const PASS_THROUGH = new Set([
  "JSXExpressionContainer",
  "ArrowFunctionExpression",
  "FunctionExpression",
  "ReturnStatement",
  "BlockStatement",
  "IfStatement",
  "ConditionalExpression",
  "LogicalExpression",
  "ParenthesizedExpression",
]);

// The node an element is the value of: an attribute when it is one, directly or
// as what a callback returns. An element held in a variable stops at the variable.
function jsxOwner(openingElement) {
  let node = openingElement.parent.parent;
  while (PASS_THROUGH.has(node?.type)) node = node.parent;
  return node;
}

// `<Button render={<button type="submit" />}>`, or a callback returning it: Base UI
// renders the element with the component's look, so the raw element is right.
function isRenderedByComponent(openingElement) {
  const owner = jsxOwner(openingElement);
  return owner?.type === "JSXAttribute" && owner.name.name === "render";
}

// `<input type="file" className="sr-only">` under a styled `<label>`: the element
// is only the picker behind a drop zone, so it has no look to drift. A
// `not-sr-only` under any variant (`sm:`, `focus:`) shows it again.
function isVisuallyHidden(openingElement) {
  const tokens = (stringAttribute(openingElement, "className") ?? "").split(/\s+/);
  return (
    tokens.includes("sr-only") && !tokens.some((token) => token.split(":").pop() === "not-sr-only")
  );
}

// A raw element with no look of its own to drift.
const isExempt = (openingElement) =>
  isRenderedByComponent(openingElement) || isVisuallyHidden(openingElement);

const noRawFormElement = {
  meta: {
    type: "suggestion",
    docs: {
      description: "Use the components under src/components/shadcn instead of raw form elements.",
    },
    messages: {
      raw: "Use {{replacement}} from #/components/shadcn instead of a raw <{{element}}>: the component owns the look, so a raw element drifts from it. If it is not there yet, add it with the shadcn CLI (docs/agents/shadcn.md).",
    },
    schema: [],
  },
  create(context) {
    return {
      JSXOpeningElement(node) {
        if (node.name.type !== "JSXIdentifier") return;
        const replacement = replacementFor(node);
        if (!replacement || isExempt(node)) return;
        const data = { element: node.name.name, replacement };
        context.report({ node, messageId: "raw", data });
      },
    };
  },
};

const ALERT_PARTS = ["AlertTitle", "AlertDescription"];

// Whitespace and `{/* comments */}` render nothing.
function isBlankChild(child) {
  return (
    (child.type === "JSXText" && child.value.trim() === "") ||
    (child.type === "JSXExpressionContainer" && child.expression.type === "JSXEmptyExpression")
  );
}

// A component the alert module does not export: a wrapper, which may render the parts.
const isWrapper = (name, alertImports) =>
  name.type !== "JSXIdentifier" || (/^[A-Z]/.test(name.name) && !alertImports.has(name.name));

// A prop, a fragment or a wrapper may bring the parts. Text and raw elements
// cannot: the parts are the alert's direct children, placed by its grid.
const hidesParts = (child, alertImports) =>
  child.type === "JSXExpressionContainer" ||
  child.type === "JSXFragment" ||
  (child.type === "JSXElement" && isWrapper(child.openingElement.name, alertImports));

// The parts the alert lacks, or none when a child hides from the rule what it brings.
function missingAlertParts(node, alertImports) {
  const children = node.children.filter((child) => !isBlankChild(child));
  if (children.some((child) => hidesParts(child, alertImports))) return [];
  const present = children.map((child) => alertImports.get(child.openingElement?.name.name));
  return ALERT_PARTS.filter((part) => !present.includes(part));
}

const alertStructure = {
  meta: {
    type: "suggestion",
    docs: {
      description: "An Alert has a title and a description.",
    },
    messages: {
      part: "Give the alert an {{part}}: the title says what is going on in a few words, the description the detail and what to do (style guide, Alerts).",
    },
    schema: [],
  },
  create(context) {
    // Each local name imported from the alert module, to its exported name.
    const alertImports = new Map();
    return {
      ImportDeclaration(node) {
        if (!node.source.value.endsWith("/components/shadcn/alert.tsx")) return;
        for (const specifier of node.specifiers) {
          alertImports.set(specifier.local.name, specifier.imported?.name);
        }
      },
      JSXElement(node) {
        const opening = node.openingElement;
        if (alertImports.get(opening.name.name) !== "Alert") return;
        for (const part of missingAlertParts(node, alertImports)) {
          context.report({ node: opening, messageId: "part", data: { part } });
        }
      },
    };
  },
};

const noRawPageTitle = {
  meta: {
    type: "suggestion",
    docs: {
      description: "A page has no title of its own: the breadcrumbs name it.",
    },
    messages: {
      title:
        "A page has no <h1>: the top bar's breadcrumbs name it, and PageHeader puts its status and actions in the top bar (style guide, Page shell).",
    },
    schema: [],
  },
  create(context) {
    return {
      JSXOpeningElement(node) {
        if (node.name.type === "JSXIdentifier" && node.name.name === "h1") {
          context.report({ node, messageId: "title" });
        }
      },
    };
  },
};

const noBareLabel = {
  meta: {
    type: "suggestion",
    docs: {
      description: "A field's label comes from the Field kit.",
    },
    messages: {
      label:
        "Use Field and FieldLabel from #/components/shadcn/field.tsx instead of Label: Field owns the spacing between a label, its input and its hint, so a hand-made wrapper drifts from it (style guide, Forms).",
    },
    schema: [],
  },
  create(context) {
    return {
      ImportDeclaration(node) {
        if (node.source.value.endsWith("/components/shadcn/label.tsx")) {
          context.report({ node, messageId: "label" });
        }
      },
    };
  },
};

const noRawTable = {
  meta: {
    type: "problem",
    docs: {
      description: "A list is a DataTable.",
    },
    messages: {
      table:
        "Use DataTable from #/components/data-table.tsx: it owns the toolbar, the 40 px rows and the pager, so a hand-made table drifts from it (style guide, Tables).",
    },
    schema: [],
  },
  create(context) {
    return {
      ImportDeclaration(node) {
        if (node.source.value.endsWith("/components/shadcn/table.tsx")) {
          context.report({ node, messageId: "table" });
        }
      },
      JSXOpeningElement(node) {
        if (node.name.name === "table") {
          context.report({ node, messageId: "table" });
        }
      },
    };
  },
};

const noRawEmpty = {
  meta: {
    type: "problem",
    docs: {
      description: "A page or a list with nothing to show is an EmptyState.",
    },
    messages: {
      empty:
        "Use EmptyState from #/components/empty-state.tsx: it owns the icon, the description and the action buttons, so a hand-made empty state drifts from it (style guide, Empty states).",
    },
    schema: [],
  },
  create(context) {
    return {
      ImportDeclaration(node) {
        if (node.source.value.endsWith("/components/shadcn/empty.tsx")) {
          context.report({ node, messageId: "empty" });
        }
      },
    };
  },
};

const noRawForm = {
  meta: {
    type: "problem",
    docs: {
      description: "A create or an edit is a FormPage.",
    },
    messages: {
      form: "Use FormPage from #/components/form-page.tsx, or for one of the style guide's exceptions FormDialog from #/components/form-dialog.tsx: they own the actions, the spinner and the refusals, so a hand-made form drifts from them (style guide, Form pages).",
    },
    schema: [],
  },
  create(context) {
    return {
      JSXOpeningElement(node) {
        if (node.name.name === "form") {
          context.report({ node, messageId: "form" });
        }
      },
    };
  },
};

const noStatusColumn = {
  meta: {
    type: "suggestion",
    docs: { description: "A list has no Estado column." },
    messages: {
      column:
        "Show the state as a Badge beside the name, in RowName's `status`, not in an Estado column (style guide, A state is a Badge beside the name).",
    },
    schema: [],
  },
  create(context) {
    return {
      Property(node) {
        if (isEstadoHeader(node)) {
          context.report({ node, messageId: "column" });
        }
      },
    };
  },
};

// `header: "Estado"`, a column's.
function isEstadoHeader(node) {
  const key = node.key?.name ?? node.key?.value;
  return key === "header" && node.value?.type === "Literal" && node.value.value === "Estado";
}

// The state words of a record that only `ArchivedBadge` may write, the old ones too.
const ARCHIVED_STATES = new Set([
  "Archivado",
  "Archivada",
  "Activo",
  "Activa",
  "Inactivo",
  "Inactiva",
]);

const useArchivedBadge = {
  meta: {
    type: "suggestion",
    docs: { description: "An archived state is ArchivedBadge." },
    messages: {
      badge:
        "Use ArchivedBadge from #/components/admin-form.tsx: it shows `Archivado` on an archived record and nothing on an active one, since a badge only shows a state out of the ordinary (style guide, Badges).",
    },
    schema: [],
  },
  create(context) {
    return {
      JSXElement(node) {
        if (node.openingElement.name.name !== "Badge") return;
        const words = node.children
          .filter((child) => child.type === "JSXText")
          .map((child) => child.value.trim())
          .join("");
        if (ARCHIVED_STATES.has(words)) {
          context.report({ node: node.openingElement, messageId: "badge" });
        }
      },
    };
  },
};

const BARE_VERBS = new Set(["Guardar", "Crear", "Agregar", "Registrar"]);

const createNamesThing = {
  meta: {
    type: "suggestion",
    docs: { description: "A create's submit button names what it makes." },
    messages: {
      label:
        "Name the thing on a create's submit button, as `Crear sede` or `Agregar cobertura`, not a bare verb (style guide, Form pages).",
    },
    schema: [],
  },
  create(context) {
    return {
      JSXOpeningElement(node) {
        const creates = node.attributes.some((item) => item.name?.name === "creates");
        const label = stringAttribute(node, "submitLabel");
        if (creates && BARE_VERBS.has(label)) {
          context.report({ node, messageId: "label" });
        }
      },
    };
  },
};

const useOptionSelect = {
  meta: {
    type: "problem",
    docs: { description: "A choice from a list is OptionSelect." },
    messages: {
      select:
        "Use OptionSelect from #/components/option-select.tsx, or the form kit's SelectField: it opens the list below the box, never over it aligned on the picked option (style guide, Forms).",
    },
    schema: [],
  },
  create(context) {
    return {
      ImportDeclaration(node) {
        if (node.source.value.endsWith("/components/shadcn/select.tsx")) {
          context.report({ node, messageId: "select" });
        }
      },
    };
  },
};

// `ArchiveIcon`, `Lucide…`: what lucide-react names its icons.
const isIconName = (name) => typeof name === "string" && /^[A-Z]\w*Icon$/.test(name);

const MOTION_DURATIONS = new Set(["100", "150", "200"]);
const MOTION_EASINGS = new Set(["ease-linear", "ease-in", "ease-out", "ease-in-out"]);

const offMotionScale = (base) => {
  const duration = /^duration-(.+)$/.exec(base);
  if (duration) return !MOTION_DURATIONS.has(duration[1]);
  if (base.startsWith("ease-")) return !MOTION_EASINGS.has(base);
  const arbitrary = /^\[(transition|animation):(.+)\]$/.exec(base);
  if (!arbitrary) return false;
  // Tailwind writes the value's spaces as underscores.
  const value = arbitrary[2].replaceAll("_", " ");
  const times = [...value.matchAll(/(\d*\.?\d+)(ms|s)(?![a-z])/g)].map(([, amount, unit]) =>
    String(Number(amount) * (unit === "s" ? 1000 : 1)),
  );
  return (
    times.some((time) => !MOTION_DURATIONS.has(time)) ||
    /cubic-bezier|steps\(|linear\(|var\(/i.test(value)
  );
};

const motionTokens = classRule({
  description: "Motion comes from the motion scale and Tailwind's easings.",
  message:
    "`{{base}}` is off the motion scale: a duration is 100 (what opens: a menu, a popover, a dialog), 150 (a hover, an overlay) or 200 (what slides: a sheet, the sidebar, a panel), and an easing is one of Tailwind's (style guide, Motion).",
  offends: offMotionScale,
});

// The sidebar's `outline` button draws its 1px edge as a shadow, as shadcn ships it.
const SIDEBAR_OUTLINE_EDGE = /^shadow-\[0_0_0_1px_var\(--sidebar-(border|accent)\)\]$/;

const edgeTokens = classRule({
  description: "An edge comes from the edge scale.",
  message:
    "`{{base}}` draws its own edge: a field takes `border-input`, a card or what floats `ring-1 ring-foreground/10`, and a shadow is one of `shadow-xs` to `shadow-lg` (style guide, Edges).",
  offends: (base) =>
    (/^shadow-((2xs|xl|2xl)(\/.*)?|\[.*|\(.*)$/.test(base) && !SIDEBAR_OUTLINE_EDGE.test(base)) ||
    (/^ring-foreground(\/|$)/.test(base) && base !== "ring-foreground/10"),
});

const noCursorClass = classRule({
  description: "A screen keeps the cursor its components set.",
  message:
    "`{{base}}` sets the cursor from a screen: the components in `src/components/shadcn` keep shadcn's own, `cursor-default` on a menu item or an option and the browser's arrow on a button (style guide).",
  offends: (base) => base === "cursor-pointer" || base === "cursor-default",
});

const stateColours = classRule({
  description: "A state's tint and its text on it come from Badge, Alert and the toast.",
  message:
    "`{{base}}` draws a state's tint or its text on it from a screen: a state shows as a `Badge`, an `Alert` or a toast's `type`, which share one look per state (`alertTones`), and text in a state's colour is shadcn's `text-destructive` (style guide).",
  offends: (base) =>
    /^[a-z]+(-[a-z]+)*?-(destructive|info|success|warning)(-foreground(\/.*)?|\/.*)$/.test(base),
});

const noIconStroke = {
  meta: {
    type: "suggestion",
    docs: { description: "An icon takes lucide's stroke." },
    messages: {
      stroke:
        "An icon takes the app's one stroke of 1.5, set in `src/styles.css`: drop `{{name}}` (style guide).",
    },
    schema: [],
  },
  create(context) {
    return {
      JSXAttribute(node) {
        const name = node.name?.name;
        if (name !== "strokeWidth" && name !== "absoluteStrokeWidth") return;
        if (!isIconName(node.parent.name?.name)) return;
        context.report({ node, messageId: "stroke", data: { name } });
      },
    };
  },
};

// The smallest target, a side in px (WCAG 2.5.8), and Tailwind's spacing step.
const MIN_TARGET = 24;
const SPACING = 4;

// What a person clicks: a button or a link, raw or ours, or an element given a
// click handler or a control's role.
const CONTROLS = new Set(["button", "a", "Button", "Link"]);
const CONTROL_ROLES = new Set(["button", "link", "checkbox", "radio", "switch", "tab", "menuitem"]);

function isControl(openingElement) {
  if (openingElement.name.type !== "JSXIdentifier") return false;
  return (
    CONTROLS.has(openingElement.name.name) ||
    hasAttribute(openingElement, "onClick") ||
    CONTROL_ROLES.has(stringAttribute(openingElement, "role"))
  );
}

// A length in px: a step of the spacing scale (`5`, `2.5`) or `[20px]`.
function lengthPx(value) {
  if (/^\d+(\.\d+)?$/.test(value)) return Number(value) * SPACING;
  const px = /^\[(\d+(?:\.\d+)?)px\]$/.exec(value);
  return px ? Number(px[1]) : undefined;
}

// A size holds from its breakpoint up (`md:`) or below it (`max-md:`): either way
// it is a size the control has at some width.
const BREAKPOINTS = new Set(
  ["sm", "md", "lg", "xl", "2xl"].flatMap((name) => [name, `max-${name}`]),
);

// The sides a size class sets, and the sides an inset widens.
const AXES = { size: ["x", "y"], w: ["x"], h: ["y"], "": ["x", "y"], "x-": ["x"], "y-": ["y"] };

const axisLengths = (axes, px) =>
  px === undefined ? [] : AXES[axes].map((axis) => ({ axis, px }));

// The px a word sets a side to at some width: `size-4`, `h-5`, `sm:w-[20px]`.
function sideLengths({ variants, base }) {
  const length =
    variants.every((variant) => BREAKPOINTS.has(variant)) && /^(size|w|h)-(.+)$/.exec(base);
  return length ? axisLengths(length[1], lengthPx(length[2])) : [];
}

const PSEUDO = new Set(["after", "before"]);

// An `after:` or `before:` word, at any width (`md:after:hidden`).
const isPseudo = ({ variants }) =>
  PSEUDO.has(variants.at(-1)) && variants.slice(0, -1).every((one) => BREAKPOINTS.has(one));

// The area a pseudo-element word is about.
const areaOf = (word) => word.variants.at(-1);

// An inset counts only at every width: one from a breakpoint up leaves the phone's size.
const atEveryWidth = (word) => word.variants.length === 1;

const insetCounts = (word, catching) => atEveryWidth(word) && catching.has(areaOf(word));

function insetPx(word, catching) {
  const inset = insetCounts(word, catching) && /^-inset-(x-|y-)?(.+)$/.exec(word.base);
  return inset ? axisLengths(inset[1] ?? "", lengthPx(inset[2])) : [];
}

// What takes a pseudo-element out of the hit area, at any width.
const NOT_CATCHING = new Set(["hidden", "pointer-events-none"]);

// The pseudo-elements that catch a click: absolute at every width, never hidden
// nor `pointer-events-none`.
function catchingAreas(pseudo) {
  const areas = (keep) => new Set(pseudo.flatMap((word) => (keep(word) ? [areaOf(word)] : [])));
  const lost = areas((word) => NOT_CATCHING.has(word.base));
  const positioned = areas((word) => atEveryWidth(word) && word.base === "absolute");
  return new Set([...positioned].filter((area) => !lost.has(area)));
}

const onAxis = (lengths, axis) => lengths.flatMap((one) => (one.axis === axis ? [one.px] : []));

// The smallest side a click lands on: each side's size plus what an `after:` or
// `before:` area that catches clicks adds to it, on both ends.
function targetPx(words) {
  const pseudo = words.filter(isPseudo);
  const catching = catchingAreas(pseudo);
  const sides = words.flatMap(sideLengths);
  const insets = pseudo.flatMap((word) => insetPx(word, catching));
  const side = (axis) =>
    Math.min(...onAxis(sides, axis)) + 2 * Math.max(0, ...onAxis(insets, axis));
  return Math.min(side("x"), side("y"));
}

const hitSlop = {
  meta: {
    type: "problem",
    docs: { description: "A control is at least 24 px a side." },
    messages: {
      small:
        "This control is {{px}} px a side, under the 24 px a finger or a shaky hand needs (WCAG 2.5.8): make it larger, or widen what it catches with `relative after:absolute after:-inset-N`, as the sidebar's actions do.",
    },
    schema: [],
  },
  create(context) {
    return {
      JSXOpeningElement(node) {
        if (!isControl(node)) return;
        // Each class list the className can be; one built at run time is not judged.
        for (const { text } of patternsOf(attributeValue(node, "className"))) {
          const px = targetPx(classWords(text));
          if (px < MIN_TARGET) context.report({ node, messageId: "small", data: { px } });
        }
      },
    };
  },
};

const noTabularNums = classRule({
  description: "Numbers keep the font's own proportional digits.",
  message:
    "`{{base}}` gives every digit the same width: numbers here are proportional, the font's own (style guide, the type is Inter).",
  offends: (base) => base === "tabular-nums",
});

export default {
  meta: { name: "ui" },
  rules: {
    ...sharedUiRules,
    "alert-structure": alertStructure,
    "create-names-thing": createNamesThing,
    "edge-tokens": edgeTokens,
    "hit-slop": hitSlop,
    "motion-tokens": motionTokens,
    "no-cursor-class": noCursorClass,
    "no-icon-stroke": noIconStroke,
    "no-bare-label": noBareLabel,
    "no-tabular-nums": noTabularNums,
    "no-raw-form": noRawForm,
    "no-raw-empty": noRawEmpty,
    "no-raw-form-element": noRawFormElement,
    "no-raw-page-title": noRawPageTitle,
    "no-raw-table": noRawTable,
    "no-status-column": noStatusColumn,
    "state-colours": stateColours,
    "use-archived-badge": useArchivedBadge,
    "use-option-select": useOptionSelect,
  },
};
