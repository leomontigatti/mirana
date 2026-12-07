// The `ui` oxlint JS plugin: the clauses of docs/agents/style-guide.md that a
// machine can judge and `@shadcn/lint` does not. `vite.config.ts` decides which
// files it runs on; its tests are tests/lint/ui-rules.test.ts.
//
// - `no-raw-form-element`: a raw form element where a ui component exists.
// - `no-native-date-input`: an input the browser draws as a date or a time.
// - `no-em-dash`: an em dash in copy.
// - `require-no-validate`: a `<form>` without `noValidate`.
// - `require-post-method`: a `<form>` without `method="post"`.
// - `alert-structure`: an `Alert` without its title and description.
// - `no-raw-page-title`: an `<h1>`, where the breadcrumbs name the page.
// - `no-bare-label`: `Label` where `FieldLabel` belongs.
// - `no-raw-table`: a `<table>` or the ui `Table` where `DataTable` belongs.
// - `no-raw-empty`: the ui `Empty` where `EmptyState` belongs.
// - `no-raw-form`: a `<form>` where `FormPage`, or for an exception `FormDialog`, belongs.
// - `no-uncontrolled-input`: a default value where `useAppForm` holds the field.
// - `no-raw-date-format`: a date or a time written for a person outside `src/lib/dates.ts`.
// - `no-status-column`: a list column headed `Estado`.
// - `use-archived-badge`: a `Badge` hand-written as a record's state (`Archivado`, `Activo`…).
// - `create-names-thing`: a create's submit button labelled with a bare verb.
// - `use-option-select`: shadcn's `Select` where `OptionSelect` belongs.
// - `motion-tokens`: a duration off the motion scale, or an easing of its own.
// - `edge-tokens`: an edge off the edge scale: a shadow past `shadow-lg`, a ring of its own.
// - `no-icon-stroke`: an icon that sets its own stroke.
// - `no-cursor-class`: a pointer or default cursor set by a screen.
// - `state-colours`: a state's tint or its text on the tint drawn by a screen.
// - `no-key-handler`: a key handler or a key listener of our own (coding-standards.md § Keyboard).
// - `focus-visible`: a focus style drawn on every click, where the keyboard's belongs.
// - `hit-slop`: a control smaller than 24 px a side (WCAG 2.5.8).
// - `no-conditional-exit-content`: an overlay's content gone the moment it starts closing.
// - `no-conditional-overlay`: an overlay mounted on a condition instead of opened with `open`.
// - `no-tabular-nums`: digits all one width, where numbers are proportional.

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

// An attribute's value is a literal or `{literal}`; the container holds it in `expression`.
const unwrap = (value) => value?.expression ?? value;

function stringAttribute(openingElement, name) {
  const value = openingElement.attributes.find((item) => item.name?.name === name)?.value;
  const literal = unwrap(value);
  return literal?.type === "Literal" ? literal.value : undefined;
}

// The input types the browser draws in its own language and clock.
const NATIVE_DATE_TYPES = new Set(["date", "time", "datetime-local", "month", "week"]);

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
      description: "Use the components under src/components/ui instead of raw form elements.",
    },
    messages: {
      raw: "Use {{replacement}} from #/components/ui instead of a raw <{{element}}>: the component owns the look, so a raw element drifts from it. If it is not there yet, add it with the shadcn CLI (docs/agents/shadcn.md).",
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

const noNativeDateInput = {
  meta: {
    type: "suggestion",
    docs: { description: "A date is a DateField and a time a TimeField." },
    messages: {
      native:
        'Use `DateField` for a date and `TimeField` for a time (the form kit; `DateInput` and `TimeInput` in src/components/date-time-input.tsx outside a form) instead of `type="{{type}}"`: the browser draws that input in its own language and clock (style guide, Forms).',
    },
    schema: [],
  },
  create(context) {
    return {
      JSXOpeningElement(node) {
        if (!/^input$|Input$/.test(node.name.name)) return;
        const type = stringAttribute(node, "type");
        if (!NATIVE_DATE_TYPES.has(type)) return;
        context.report({ node, messageId: "native", data: { type } });
      },
    };
  },
};

const EM_DASH = /\u2014|&mdash;|&#8212;|&#x2014;/i;

const noEmDash = {
  meta: {
    type: "suggestion",
    docs: { description: "No em dash in copy." },
    messages: {
      emDash:
        "An em dash in copy: write a period or a comma in a sentence, and show nothing for an empty value unless the screen's rule names what stands for it (docs/agents/style-guide.md, Copy).",
    },
    schema: [],
  },
  create(context) {
    const check = (node, text) => {
      if (typeof text === "string" && EM_DASH.test(text)) {
        context.report({ node, messageId: "emDash" });
      }
    };
    return {
      Literal: (node) => check(node, node.value),
      TemplateElement: (node) => check(node, node.value.cooked),
      JSXText: (node) => check(node, node.raw ?? node.value),
    };
  },
};

// `noValidate` alone is `true`; any value other than a literal `false` counts as set.
function setsNoValidate(openingElement) {
  const attribute = openingElement.attributes.find((item) => item.name?.name === "noValidate");
  if (!attribute) return false;
  const literal = unwrap(attribute.value);
  return !(literal?.type === "Literal" && literal.value === false);
}

const requireNoValidate = {
  meta: {
    type: "problem",
    docs: {
      description: "A <form> turns off the browser's validation with noValidate.",
    },
    messages: {
      missing:
        "Add noValidate to the <form>: the form validates on submit with its own Spanish messages under each field, and without it the browser's native popup runs first, in the browser's language and style, so the two fight (GOV.UK's validation pattern turns HTML5 validation off too).",
    },
    schema: [],
  },
  create(context) {
    return {
      JSXOpeningElement(node) {
        if (node.name.type !== "JSXIdentifier" || node.name.name !== "form") return;
        if (!setsNoValidate(node)) context.report({ node, messageId: "missing" });
      },
    };
  },
};

const requirePostMethod = {
  meta: {
    type: "problem",
    docs: {
      description:
        'A <form> takes method="post", so a native submit keeps its fields out of the URL.',
    },
    messages: {
      missing:
        'Add method="post" to the <form>: submitted before the page hydrates, the browser sends it on its own, and without it as a GET, which puts every field, a password included, in the URL, the history and any access log.',
    },
    schema: [],
  },
  create(context) {
    return {
      JSXOpeningElement(node) {
        if (node.name.type !== "JSXIdentifier" || node.name.name !== "form") return;
        if (stringAttribute(node, "method")?.toLowerCase() !== "post") {
          context.report({ node, messageId: "missing" });
        }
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
        if (!node.source.value.endsWith("/components/ui/alert.tsx")) return;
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
        "Use Field and FieldLabel from #/components/ui/field.tsx instead of Label: Field owns the spacing between a label, its input and its hint, so a hand-made wrapper drifts from it (style guide, Forms).",
    },
    schema: [],
  },
  create(context) {
    return {
      ImportDeclaration(node) {
        if (node.source.value.endsWith("/components/ui/label.tsx")) {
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
        if (node.source.value.endsWith("/components/ui/table.tsx")) {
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
        if (node.source.value.endsWith("/components/ui/empty.tsx")) {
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

const noUncontrolledInput = {
  meta: {
    type: "problem",
    docs: {
      description: "A form's values live in useAppForm.",
    },
    messages: {
      input:
        "Use a field from useAppForm in #/components/app-form.tsx: the form then knows what changed, so Descartar cambios and the question before leaving work (style guide, Forms).",
    },
    schema: [],
  },
  create(context) {
    return {
      JSXAttribute(node) {
        if (node.name.name === "defaultValue" || node.name.name === "defaultChecked") {
          context.report({ node, messageId: "input" });
        }
      },
    };
  },
};

// date-fns' functions that write a date by a pattern.
const PATTERN_FORMATS = new Set(["format", "formatDate", "lightFormat"]);

// A pattern a date is stored or compared in, never shown: ISO from the year on
// (`yyyy-MM-dd`, `yyyy-MM-dd'T'HH:mm`), or one number alone (`m`).
const isMachinePattern = (pattern) =>
  pattern.startsWith("yyyy-MM") || /^(yyyy|MM?|dd?|HH?|mm?|ss?)$/.test(pattern);

// The patterns a call's argument can be, each as its node and text: a string,
// a template without expressions, or either branch of a condition. Anything
// else is not judged.
function patternsOf(node) {
  if (node?.type === "ConditionalExpression") {
    return [...patternsOf(node.consequent), ...patternsOf(node.alternate)];
  }
  if (node?.type === "Literal" && typeof node.value === "string") {
    return [{ node, text: node.value }];
  }
  const plainTemplate = node?.type === "TemplateLiteral" && node.expressions.length === 0;
  return plainTemplate ? [{ node, text: node.quasis[0].value.cooked }] : [];
}

// An object property's key, written as a name or as a string.
const keyOf = (property) => property.key?.name ?? property.key?.value;

// `Intl.DateTimeFormat(locale, { timeZone })` writes nothing a person reads
// itself: it is how a zone's name is checked.
function asksOnlyZone(options) {
  return (
    options?.type === "ObjectExpression" &&
    options.properties.length > 0 &&
    options.properties.every(
      (property) => property.type === "Property" && keyOf(property) === "timeZone",
    )
  );
}

const isIntlDateTimeFormat = (callee) =>
  callee?.type === "MemberExpression" &&
  callee.object?.name === "Intl" &&
  callee.property?.name === "DateTimeFormat";

const LOCALE_STRINGS = new Set(["toLocaleDateString", "toLocaleTimeString"]);

// The options only a date takes: a number's `toLocaleString` takes none of them,
// so they tell a date's apart without its type.
const DATE_OPTIONS = new Set([
  "dateStyle",
  "timeStyle",
  "weekday",
  "era",
  "year",
  "month",
  "day",
  "hour",
  "minute",
  "second",
  "hour12",
  "hourCycle",
]);

const asksDateParts = (options) =>
  options?.type === "ObjectExpression" &&
  options.properties.some((property) => DATE_OPTIONS.has(keyOf(property)));

// `date.toLocaleDateString()`, or `toLocaleString` asked for a date's parts.
function writesLocaleString(node) {
  const method = node.callee?.property?.name;
  return (
    LOCALE_STRINGS.has(method) || (method === "toLocaleString" && asksDateParts(node.arguments[1]))
  );
}

const noRawDateFormat = {
  meta: {
    type: "problem",
    docs: {
      description: "A date or a time a person reads is written by src/lib/dates.ts.",
    },
    messages: {
      format:
        "Write a date or a time a person reads with src/lib/dates.ts (formatDate, formatTime, formatDateTime, formatDay, formatShortDay, formatDayHeading, formatDayHeadingWithYear, formatLocalDate, formatMonth, formatPromptNow): every screen then writes it the same way, in the zone passed. A pattern a date is stored in, such as yyyy-MM-dd, is fine here.",
    },
    schema: [],
  },
  create(context) {
    // Local names of date-fns' pattern functions, as this file imports them.
    const formats = new Set();
    const report = (node) => context.report({ node, messageId: "format" });
    const shownPatterns = (node) =>
      node.callee?.type === "Identifier" && formats.has(node.callee.name)
        ? patternsOf(node.arguments[1]).filter((pattern) => !isMachinePattern(pattern.text))
        : [];
    const writesForPerson = (node) =>
      (isIntlDateTimeFormat(node.callee) && !asksOnlyZone(node.arguments[1])) ||
      writesLocaleString(node);
    const check = (node) => {
      shownPatterns(node).forEach((pattern) => report(pattern.node));
      if (writesForPerson(node)) report(node);
    };
    return {
      ImportDeclaration(node) {
        if (node.source.value !== "date-fns") return;
        node.specifiers
          .filter((one) => one.type === "ImportSpecifier" && PATTERN_FORMATS.has(one.imported.name))
          .forEach((one) => formats.add(one.local.name));
      },
      CallExpression: check,
      NewExpression: check,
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
        if (node.source.value.endsWith("/components/ui/select.tsx")) {
          context.report({ node, messageId: "select" });
        }
      },
    };
  },
};

// `ArchiveIcon`, `Lucide…`: what lucide-react names its icons.
const isIconName = (name) => typeof name === "string" && /^[A-Z]\w*Icon$/.test(name);

// A class list's words, each split into its variants (`hover:`, `data-open:`…) and
// its base: the colon of a variant sits outside brackets, a colon inside them is the value's.
function classWords(text) {
  return text.split(/\s+/).flatMap((word) => {
    let depth = 0;
    let start = 0;
    const variants = [];
    for (let index = 0; index < word.length; index++) {
      const char = word[index];
      if (char === "[" || char === "(") depth++;
      else if (char === "]" || char === ")") depth--;
      else if (char === ":" && depth === 0) {
        variants.push(word.slice(start, index));
        start = index + 1;
      }
    }
    const base = word.slice(start).replace(/^!|!$/g, "");
    return base ? [{ word, variants, base }] : [];
  });
}

// Reports each class word of the file's strings that `offends` names, by its base
// (`{{base}}` in the message) or, given its variants, as the whole word (`{{word}}`).
function classRule({ description, message, offends }) {
  return {
    meta: {
      type: "suggestion",
      docs: { description },
      messages: { offending: message },
      schema: [],
    },
    create(context) {
      function check(node, text) {
        for (const { word, variants, base } of classWords(text)) {
          if (offends(base, variants)) {
            context.report({ node, messageId: "offending", data: { base, word } });
          }
        }
      }
      return {
        Literal(node) {
          if (typeof node.value === "string") check(node, node.value);
        },
        TemplateElement(node) {
          check(node, node.value.cooked ?? node.value.raw);
        },
      };
    },
  };
}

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
    "`{{base}}` sets the cursor from a screen: the components in `src/components/ui` keep shadcn's own, `cursor-default` on a menu item or an option and the browser's arrow on a button (style guide).",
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

const KEY_EVENTS = /^key(down|up|press)$/;
const KEY_PROPS = /^onKey(Down|Up|Press)(Capture)?$/;

const noKeyHandler = {
  meta: {
    type: "problem",
    docs: { description: "The keyboard is Tab and what the browser and Base UI give a control." },
    messages: {
      key: "`{{name}}` is a key handler of our own: the keyboard is Tab and what the browser and Base UI give a control, and a shortcut is Leo's decision, not part of another change (docs/agents/coding-standards.md § Keyboard).",
    },
    schema: [],
  },
  create(context) {
    return {
      JSXAttribute(node) {
        const name = node.name?.name;
        if (typeof name !== "string" || !KEY_PROPS.test(name)) return;
        context.report({ node, messageId: "key", data: { name } });
      },
      // Props built as an object and spread onto an element.
      Property(node) {
        if (node.computed || node.parent.type !== "ObjectExpression") return;
        const name = node.key.name ?? node.key.value;
        if (typeof name !== "string" || !KEY_PROPS.test(name)) return;
        context.report({ node, messageId: "key", data: { name } });
      },
      CallExpression(node) {
        if ((node.callee.property ?? node.callee).name !== "addEventListener") return;
        const event = node.arguments[0];
        if (event?.type !== "Literal" || !KEY_EVENTS.test(event.value)) return;
        context.report({ node, messageId: "key", data: { name: event.value } });
      },
    };
  },
};

// `focus:`, `group-focus:`, `peer-focus/name:`: drawn whenever the element has
// focus, a click included. `focus-visible:` and `focus-within:` are other variants.
const CLICK_FOCUS = /^(group-|peer-)?focus(\/.+)?$/;

const focusVisible = classRule({
  description: "A focus style shows for the keyboard only.",
  message:
    "`{{word}}` draws on every click, since a click focuses too: style the keyboard's focus with `focus-visible:` (style guide, focus is a grey ring).",
  offends: (_base, variants) => variants.some((variant) => CLICK_FOCUS.test(variant)),
});

// The smallest target, a side in px (WCAG 2.5.8), and Tailwind's spacing step.
const MIN_TARGET = 24;
const SPACING = 4;

// What a person clicks: a button or a link, raw or ours, or an element given a
// click handler or a control's role.
const CONTROLS = new Set(["button", "a", "Button", "Link"]);
const CONTROL_ROLES = new Set(["button", "link", "checkbox", "radio", "switch", "tab", "menuitem"]);

const hasAttribute = (openingElement, name) =>
  openingElement.attributes.some((item) => item.name?.name === name);

const attributeValue = (openingElement, name) =>
  unwrap(openingElement.attributes.find((item) => item.name?.name === name)?.value);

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

// What closes with an exit animation, by the name its component has.
const OVERLAY = /(Dialog|Sheet|Popover|Drawer|Collapsible)$/;

const isNode = (value) => typeof value?.type === "string";

// A node's children, without its parent, nor a call's callee, which is not a value read.
const SKIPPED_KEYS = new Set(["parent", "callee"]);

const childNodes = (node) =>
  Object.entries(node).flatMap(([key, child]) =>
    SKIPPED_KEYS.has(key) ? [] : [child].flat().filter(isNode),
  );

// The values an expression reads, each as its path (`picked`, `props.picked`):
// a name or a chain of plain properties, taken whole.
function readPaths(node, paths = new Set()) {
  const path = pathOf(node);
  if (path) paths.add(path);
  // A path's run-time keys are values read too: `flags[picked]` reads `picked`.
  (path ? keysRead(node) : childNodes(node)).forEach((child) => readPaths(child, paths));
  return paths;
}

function keysRead(node) {
  if (node.type !== "MemberExpression") return [];
  const key = node.computed && node.property.type !== "Literal" ? [node.property] : [];
  return [...keysRead(node.object), ...key];
}

const nameOf = (identifier) => (identifier.name === "undefined" ? undefined : identifier.name);

function pathOf(node) {
  if (node.type === "Identifier") return nameOf(node);
  return node.type === "MemberExpression" ? memberPath(node) : undefined;
}

function memberPath(node) {
  const object = pathOf(node.object);
  return object && `${object}.${propertyName(node)}`;
}

// `flags.help`, `flags["help"]`, or `flags[]` for a key known only at run time.
function propertyName(member) {
  if (!member.computed) return member.property.name;
  return member.property.type === "Literal" ? String(member.property.value) : "[]";
}

// The values an overlay's `open` reads.
function openPaths(element) {
  const open = attributeValue(element.openingElement, "open");
  return open ? readPaths(open) : new Set();
}

// The condition a child of JSX is shown on: `{x && …}` or `{x ? … : …}`.
const CONDITIONS = new Map([
  ["LogicalExpression", (node) => (node.operator === "&&" ? node.left : undefined)],
  ["ConditionalExpression", (node) => node.test],
]);

const JSX_PARENTS = new Set(["JSXElement", "JSXFragment"]);

const shownOn = (container) =>
  JSX_PARENTS.has(container.parent?.type)
    ? CONDITIONS.get(container.expression.type)?.(container.expression)
    : undefined;

// `picked` and `picked.id` are the same value: clearing `picked` clears both.
const within = (path, other) => path === other || path.startsWith(`${other}.`);

const readsSame = (path, shown) => [...shown].some((one) => within(path, one) || within(one, path));

const isOverlay = (node) =>
  node.type === "JSXElement" && OVERLAY.test(node.openingElement.name.name ?? "");

// The overlay around `node` whose `open` reads a value of `shown`, and that value.
function overlayOpenedBy(node, shown) {
  for (let at = node.parent; at; at = at.parent) {
    const path = isOverlay(at)
      ? [...openPaths(at)].find((one) => readsSame(one, shown))
      : undefined;
    if (path) return { path, overlay: at.openingElement.name.name };
  }
  return undefined;
}

const noConditionalExitContent = {
  meta: {
    type: "problem",
    docs: { description: "An overlay keeps its content while it closes." },
    messages: {
      content:
        "`{{path}}` both opens this {{overlay}} and shows its content, so clearing it to close empties the box on the first frame of its exit animation: keep the last value until it has closed, in state kept while the new one is unset, or cleared in `onOpenChangeComplete` (style guide, Motion).",
    },
    schema: [],
  },
  create(context) {
    return {
      JSXExpressionContainer(node) {
        const condition = shownOn(node);
        const found = condition && overlayOpenedBy(node, readPaths(condition));
        if (found) context.report({ node, messageId: "content", data: found });
      },
    };
  },
};

const unparenthesized = (node) =>
  node?.type === "ParenthesizedExpression" ? unparenthesized(node.expression) : node;

// What a JSX child shows only on a condition: `{x && …}`, or each branch of `{x ? … : …}`.
const BRANCHES = new Map([
  ["LogicalExpression", (node) => (node.operator === "&&" ? [node.right] : [])],
  ["ConditionalExpression", (node) => [node.consequent, node.alternate]],
]);

const isJsxChild = (container) => JSX_PARENTS.has(container.parent?.type);

const branchesOfExpression = (expression) =>
  (BRANCHES.get(expression.type)?.(expression) ?? []).map(unparenthesized);

const branchesOf = (container) =>
  isJsxChild(container) ? branchesOfExpression(container.expression) : [];

// An overlay whose opening is driven from outside. One without `open` keeps its own
// trigger inside, so mounting it on a condition only gates the trigger.
const isDrivenOverlay = (node) =>
  node?.type === "JSXElement" &&
  isOverlay(node) &&
  ["open", "defaultOpen"].some((name) => hasAttribute(node.openingElement, name));

// What a branch holds that shows on its condition too: a fragment's children, and
// each branch of a condition nested in it (`ready && (canEdit ? <Dialog open /> : null)`).
const innerBranches = (node) =>
  node?.type === "JSXFragment" ? node.children : branchesOfExpression(node ?? {});

// The driven overlays a branch shows, through fragments and nested conditions.
const overlaysIn = (node) => {
  const inner = innerBranches(node);
  return inner.length > 0 ? inner.flatMap(overlaysIn) : [node].filter(isDrivenOverlay);
};

// `isMobile ? <Drawer open … /> : <Dialog open … />` swaps one overlay for another.
const swapsOverlays = (shown) => shown.length === 2 && shown.every((one) => one.length > 0);

const noConditionalOverlay = {
  meta: {
    type: "problem",
    docs: { description: "An overlay stays mounted and opens through `open`." },
    messages: {
      mounted:
        "Keep this {{overlay}} mounted and open it with `open`: mounted on a condition, it is gone the moment the condition clears, so it never plays its exit animation nor gives the focus back to what opened it.",
    },
    schema: [],
  },
  create(context) {
    return {
      JSXExpressionContainer(node) {
        const shown = branchesOf(node).map(overlaysIn);
        if (swapsOverlays(shown)) return;
        for (const { openingElement } of shown.flat()) {
          const data = { overlay: openingElement.name.name };
          context.report({ node: openingElement, messageId: "mounted", data });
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
    "alert-structure": alertStructure,
    "create-names-thing": createNamesThing,
    "edge-tokens": edgeTokens,
    "focus-visible": focusVisible,
    "hit-slop": hitSlop,
    "motion-tokens": motionTokens,
    "no-cursor-class": noCursorClass,
    "no-icon-stroke": noIconStroke,
    "no-key-handler": noKeyHandler,
    "no-bare-label": noBareLabel,
    "no-conditional-overlay": noConditionalOverlay,
    "no-tabular-nums": noTabularNums,
    "no-conditional-exit-content": noConditionalExitContent,
    "no-em-dash": noEmDash,
    "no-native-date-input": noNativeDateInput,
    "no-raw-date-format": noRawDateFormat,
    "no-raw-form": noRawForm,
    "no-raw-empty": noRawEmpty,
    "no-raw-form-element": noRawFormElement,
    "no-raw-page-title": noRawPageTitle,
    "no-raw-table": noRawTable,
    "no-status-column": noStatusColumn,
    "state-colours": stateColours,
    "no-uncontrolled-input": noUncontrolledInput,
    "require-no-validate": requireNoValidate,
    "require-post-method": requirePostMethod,
    "use-archived-badge": useArchivedBadge,
    "use-option-select": useOptionSelect,
  },
};
