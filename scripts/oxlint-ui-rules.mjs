// The rules of the `ui` oxlint JS plugin that any screen of a sibling project keeps,
// whatever its design. A project with rules of its own spreads `sharedUiRules` into its
// own `ui` plugin, and one without loads this file as the plugin. `lint-rules.ts` turns
// them on (`uiRules`); their tests are tests/lint/shared-ui-rules.test.ts.
//
// - `no-native-date-input`: an input the browser draws as a date or a time.
// - `no-em-dash`: an em dash in copy.
// - `require-no-validate`: a `<form>` without `noValidate`.
// - `require-post-method`: a `<form>` without `method="post"`.
// - `no-uncontrolled-input`: a default value where the form's state holds the field.
// - `no-raw-date-format`: a date or a time written for a person outside `src/lib/dates.ts`.
// - `no-key-handler`: a key handler or a key listener of our own.
// - `focus-visible`: a focus style drawn on every click, where the keyboard's belongs.
// - `no-conditional-exit-content`: an overlay's content gone the moment it starts closing.
// - `no-conditional-overlay`: an overlay mounted on a condition instead of opened with `open`.

// An attribute's value is a literal or `{literal}`; the container holds it in `expression`.
/** @public A project's own ui rules use it too. */
export const unwrap = (value) => value?.expression ?? value;

/** @public A project's own ui rules use it too. */
export function stringAttribute(openingElement, name) {
  const value = openingElement.attributes.find((item) => item.name?.name === name)?.value;
  const literal = unwrap(value);
  return literal?.type === "Literal" ? literal.value : undefined;
}

// The input types the browser draws in its own language and clock.
/** @public A project's own ui rules use it too. */
export const NATIVE_DATE_TYPES = new Set(["date", "time", "datetime-local", "month", "week"]);

/** @public A project's own ui rules use it too. */
export const hasAttribute = (openingElement, name) =>
  openingElement.attributes.some((item) => item.name?.name === name);

/** @public A project's own ui rules use it too. */
export const attributeValue = (openingElement, name) =>
  unwrap(openingElement.attributes.find((item) => item.name?.name === name)?.value);

const BRACKETS = new Map([
  ["[", 1],
  ["(", 1],
  ["]", -1],
  [")", -1],
]);

// Where a word's variants end: the colon of a variant sits outside brackets, a colon
// inside them is the value's.
function variantColons(word) {
  let depth = 0;
  return word.split("").flatMap((char, index) => {
    depth += BRACKETS.get(char) ?? 0;
    return char === ":" && depth === 0 ? [index] : [];
  });
}

// A class list's words, each split into its variants (`hover:`, `data-open:`…) and its base.
/** @public A project's own ui rules use it too. */
export function classWords(text) {
  return text.split(/\s+/).flatMap((word) => {
    const colons = variantColons(word);
    const pieces = [0, ...colons.map((at) => at + 1)].map((from, nth) =>
      word.slice(from, colons[nth]),
    );
    const base = pieces.at(-1).replace(/^!|!$/g, "");
    return base ? [{ word, variants: pieces.slice(0, -1), base }] : [];
  });
}

// Reports each class word of the file's strings that `offends` names, by its base
// (`{{base}}` in the message) or, given its variants, as the whole word (`{{word}}`).
/** @public A project's own ui rules use it too. */
export function classRule({ description, message, offends }) {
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

const noNativeDateInput = {
  meta: {
    type: "suggestion",
    docs: { description: "A date is a DateField and a time a TimeField." },
    messages: {
      native:
        'Use `DateField` for a date and `TimeField` for a time instead of `type="{{type}}"`: the browser draws that input in its own language and clock.',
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
        "An em dash in copy: write a period or a comma in a sentence, and show nothing for an empty value unless the screen's rule names what stands for it (a project's docs/agents/style-guide.md, Copy).",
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

const noUncontrolledInput = {
  meta: {
    type: "problem",
    docs: {
      description: "A form's values live in its state.",
    },
    messages: {
      input:
        "Hold the field's value in state, in a form with useAppForm: the form then knows what changed, so discarding changes and the question before leaving work.",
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
/** @public A project's own ui rules use it too. */
export function patternsOf(node) {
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
        "Write a date or a time a person reads with src/lib/dates.ts: every screen then writes it the same way, in one zone. A pattern a date is stored in, such as yyyy-MM-dd, is fine here.",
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

const KEY_EVENTS = /^key(down|up|press)$/;
const KEY_PROPS = /^onKey(Down|Up|Press)(Capture)?$/;

const noKeyHandler = {
  meta: {
    type: "problem",
    docs: { description: "The keyboard is Tab and what the browser and Base UI give a control." },
    messages: {
      key: "`{{name}}` is a key handler of our own: the keyboard is Tab and what the browser and Base UI give a control, and a shortcut is the owner's decision, not part of another change (docs/agents/coding-standards.md).",
    },
    schema: [],
  },
  create(context) {
    const report = (node, name, keys) => {
      if (typeof name === "string" && keys.test(name)) {
        context.report({ node, messageId: "key", data: { name } });
      }
    };
    return {
      JSXAttribute: (node) => report(node, node.name.name, KEY_PROPS),
      // Props built as an object and spread onto an element.
      "ObjectExpression > Property[computed=false]": (node) => report(node, keyOf(node), KEY_PROPS),
      CallExpression(node) {
        const callee = node.callee.property ?? node.callee;
        if (callee.name === "addEventListener") report(node, node.arguments[0]?.value, KEY_EVENTS);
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
    "`{{word}}` draws on every click, since a click focuses too: style the keyboard's focus with `focus-visible:`.",
  offends: (_base, variants) => variants.some((variant) => CLICK_FOCUS.test(variant)),
});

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
        "`{{path}}` both opens this {{overlay}} and shows its content, so clearing it to close empties the box on the first frame of its exit animation: keep the last value until it has closed, in state kept while the new one is unset, or cleared in `onOpenChangeComplete`.",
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

export const sharedUiRules = {
  "focus-visible": focusVisible,
  "no-conditional-exit-content": noConditionalExitContent,
  "no-conditional-overlay": noConditionalOverlay,
  "no-em-dash": noEmDash,
  "no-key-handler": noKeyHandler,
  "no-native-date-input": noNativeDateInput,
  "no-raw-date-format": noRawDateFormat,
  "no-uncontrolled-input": noUncontrolledInput,
  "require-no-validate": requireNoValidate,
  "require-post-method": requirePostMethod,
};

/** @public The plugin itself, where a project has no ui rules of its own. */
export default { meta: { name: "ui" }, rules: sharedUiRules };
