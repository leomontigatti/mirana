import { cloudflare } from "@cloudflare/vite-plugin";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig } from "vite-plus";
import type { Plugin } from "vite-plus";

import typeAssertionAllowlist from "./scripts/type-assertion-allowlist.json" with { type: "json" };
import { devPort } from "./scripts/worktree-port.ts";

// A worktree's `.env.local` (`scripts/worktree-port.ts`) holds its own PORT. Strict, so
// a port another server holds fails loudly instead of drifting to the next one.
const port = devPort(process.cwd());

// The browser suite's servers (`playwright.config.ts`) name their own storage here,
// and read no `.env`: their variables come from the command that starts them, which
// clears the rest, so an auth secret in a local `.env` cannot switch the suite off
// the dev sign-in.
const e2eState = process.env.MIRANA_E2E_STATE;

// Oxlint's correctness category, pinned rule by rule as errors: an Oxlint upgrade
// adds a rule only through this list, and no rule sits as a warning nobody reads.
// All but `unicorn/no-useless-spread`, which flags spreads that group values on purpose.
const correctness = [
  "constructor-super",
  "for-direction",
  "getter-return",
  "no-async-promise-executor",
  "no-caller",
  "no-class-assign",
  "no-compare-neg-zero",
  "no-cond-assign",
  "no-const-assign",
  "no-constant-binary-expression",
  "no-constant-condition",
  "no-control-regex",
  "no-debugger",
  "no-delete-var",
  "no-dupe-class-members",
  "no-dupe-else-if",
  "no-dupe-keys",
  "no-duplicate-case",
  "no-empty-character-class",
  "no-empty-pattern",
  "no-empty-static-block",
  "no-eval",
  "no-ex-assign",
  "no-extra-boolean-cast",
  "no-func-assign",
  "no-global-assign",
  "no-import-assign",
  "no-invalid-regexp",
  "no-irregular-whitespace",
  "no-iterator",
  "no-loss-of-precision",
  "no-misleading-character-class",
  "no-new-native-nonconstructor",
  "no-nonoctal-decimal-escape",
  "no-obj-calls",
  "no-self-assign",
  "no-setter-return",
  "no-shadow-restricted-names",
  "no-sparse-arrays",
  "no-this-before-super",
  "no-unassigned-vars",
  "no-unreachable",
  "no-unsafe-finally",
  "no-unsafe-negation",
  "no-unsafe-optional-chaining",
  "no-unused-expressions",
  "no-unused-labels",
  "no-unused-private-class-members",
  "no-unused-vars",
  "no-useless-backreference",
  "no-useless-catch",
  "no-useless-escape",
  "no-useless-rename",
  "no-with",
  "require-yield",
  "use-isnan",
  "valid-typeof",
  "import/default",
  "import/namespace",
  "react/error-boundaries",
  "react/forward-ref-uses-ref",
  "react/globals",
  "react/immutability",
  "react/incompatible-library",
  "react/jsx-key",
  "react/jsx-no-duplicate-props",
  "react/jsx-no-undef",
  "react/jsx-props-no-spread-multi",
  "react/no-children-prop",
  "react/no-danger-with-children",
  "react/no-did-mount-set-state",
  "react/no-did-update-set-state",
  "react/no-direct-mutation-state",
  "react/no-find-dom-node",
  "react/no-is-mounted",
  "react/no-render-return-value",
  "react/no-string-refs",
  "react/no-this-in-sfc",
  "react/no-unsafe",
  "react/no-will-update-set-state",
  "react/preserve-manual-memoization",
  "react/purity",
  "react/refs",
  "react/set-state-in-effect",
  "react/set-state-in-render",
  "react/static-components",
  "react/use-memo",
  "react/void-dom-elements-no-children",
  "react/void-use-memo",
  "typescript/await-thenable",
  "typescript/no-array-delete",
  "typescript/no-base-to-string",
  "typescript/no-duplicate-enum-values",
  "typescript/no-duplicate-type-constituents",
  "typescript/no-extra-non-null-assertion",
  "typescript/no-for-in-array",
  "typescript/no-implied-eval",
  "typescript/no-meaningless-void-operator",
  "typescript/no-misused-new",
  "typescript/no-misused-spread",
  "typescript/no-non-null-asserted-optional-chain",
  "typescript/no-redundant-type-constituents",
  "typescript/no-this-alias",
  "typescript/no-unnecessary-parameter-property-assignment",
  "typescript/no-unsafe-declaration-merging",
  "typescript/no-unsafe-unary-minus",
  "typescript/no-useless-default-assignment",
  "typescript/no-useless-empty-export",
  "typescript/no-wrapper-object-types",
  "typescript/prefer-as-const",
  "typescript/prefer-namespace-keyword",
  "typescript/require-array-sort-compare",
  "typescript/restrict-template-expressions",
  "typescript/triple-slash-reference",
  "typescript/unbound-method",
  "unicorn/no-await-in-promise-methods",
  "unicorn/no-empty-file",
  "unicorn/no-invalid-fetch-options",
  "unicorn/no-invalid-remove-event-listener",
  "unicorn/no-new-array",
  "unicorn/no-single-promise-in-promise-methods",
  "unicorn/no-thenable",
  "unicorn/no-unnecessary-await",
  "unicorn/no-useless-fallback-in-spread",
  "unicorn/no-useless-length-check",
  "unicorn/prefer-set-size",
  "unicorn/prefer-string-starts-ends-with",
  "oxc/bad-array-method-on-arguments",
  "oxc/bad-char-at-comparison",
  "oxc/bad-comparison-sequence",
  "oxc/bad-match-all-arg",
  "oxc/bad-min-max-func",
  "oxc/bad-object-literal-comparison",
  "oxc/bad-replace-all-arg",
  "oxc/const-comparisons",
  "oxc/double-comparisons",
  "oxc/erasing-op",
  "oxc/missing-throw",
  "oxc/number-arg-out-of-range",
  "oxc/only-used-in-recursion",
  "oxc/uninvoked-array-callback",
  "promise/no-callback-in-promise",
  "promise/no-new-statics",
  "promise/valid-params",
];

const generated = [
  "src/routeTree.gen.ts",
  "src/organization/migrations/**",
  "worker-configuration.d.ts",
];
// Agent skills copied from dependencies (`skills-lock.json`), and Claude Code's links
// to them: theirs, kept as published.
const vendoredSkills = [".agents/skills/**", ".claude/skills/**"];

const effectImports = {
  name: "react",
  importNames: ["useEffect", "useLayoutEffect", "useInsertionEffect", "default"],
  message:
    "An effect hides a transition: put it in an event handler, in derived state, in a loader, or in a named hook in src/hooks (docs/agents/coding-standards.md#react).",
};
const alertDialogImports = {
  group: ["**/alert-dialog.tsx"],
  message:
    "A confirmation is a ConfirmDialog (src/components/confirm-dialog.tsx), which holds its question, its description and its buttons in one shape (docs/agents/style-guide.md, Confirming an action).",
};
// drizzle-orm and every module of it, since each dialect's expressions re-export both.
// Outside the object, objectStorageImports rejects drizzle whole and says why.
const drizzleListImports = {
  group: ["drizzle-orm", "drizzle-orm/**"],
  importNames: ["inArray", "notInArray"],
  message:
    "In the organization object, a list reaches a query through inList or notInList (src/organization/database.ts): inArray binds a parameter per value, past the 100 the object's SQLite allows a query (docs/agents/coding-standards.md#mirana-rules).",
};
// The organization's data is reached only through the object's methods: outside the
// object, nothing imports its database, its schema or drizzle, by alias or relative path.
const objectStorageMessage =
  "The organization's data is read and written only by the object's methods: a route, a server function or a component calls one through withOrganization() (src/server/with-organization.ts), and never imports the object's database, its schema or drizzle (docs/agents/coding-standards.md#mirana-rules).";
const objectTables = [
  "**/organization/database",
  "**/organization/database.*",
  "**/organization/*schema*",
  "**/organization/migrations/*",
];
const objectStorageImports = {
  group: ["drizzle-orm", "drizzle-orm/*", ...objectTables],
  message: objectStorageMessage,
};
const objectTableImports = { group: objectTables, message: objectStorageMessage };
// The modules that own a system boundary, the only ones a test mocks: underthing's
// channel, which makes every call to Meta, the assistant's model, the sign-in accounts, Workers AI's transcription, and
// the assistant's typing pause (a timer).
const boundaryModules = {
  modules: [
    "#/organization/whatsapp-channel.ts",
    "#/organization/assistant-model.ts",
    "#/organization/accounts.ts",
    "#/organization/transcription.ts",
    "#/organization/typing-pause.ts",
  ],
};
// Where a network call belongs, for the ban on the global `fetch` below.
const fetchBan =
  "A network call goes through the module that owns its boundary, which tests fake or inject a fetcher into: Meta only through underthing's channel, over its service binding (src/organization/whatsapp-channel.ts). A new external service gets a module of its own, added to this rule's override in vite.config.ts.";
const fetchProperties = ["globalThis", "window", "self"].map((object) => ({
  object,
  property: "fetch",
  message: fetchBan,
}));
// Only `send()` in src/organization/sending.ts reaches Meta's send calls.
const sendProperties = ["sendText", "sendTemplate"].map((property) => ({
  property,
  message:
    "A message reaches Meta only through send() in src/organization/sending.ts, which checks that it may go, holds the number on a limit and stores the message (docs/agents/codebase-map.md).",
}));

// Only `useRefresh` invalidates the router, so a save also reads the live queries again.
const routerProperties = [
  {
    object: "router",
    property: "invalidate",
    message:
      "A save reads the route's loaders and the live queries again together: call the refresh from useRefresh() (src/hooks/use-refresh.ts), never router.invalidate() (docs/adr/0016-live-updates-by-signal.md).",
  },
];

// The organization object's migrations are `.sql` files its generated index
// imports (`src/organization/migrations/migrations.js`): each loads as its text.
const sqlAsText: Plugin = {
  name: "mirana:sql-as-text",
  transform(code, id) {
    return id.endsWith(".sql")
      ? { code: `export default ${JSON.stringify(code)};`, map: null }
      : null;
  },
};

/**
 * The Workers tests' timeout, above Vitest's 5 s: the slowest took 3.6 s in a whole-suite run
 * (2.7 s alone), and other work on the laptop, outside `scripts/test-lock.sh`, slows them more.
 */
const workersTestTimeout = 15_000;

/** The Workers tests whose object runs with Better Auth's secret (the `workers-auth` project). */
const betterAuthWorkerTests = [
  "src/server/auth.workers.test.ts",
  "src/server/live-socket.workers.test.ts",
];

/**
 * The Workers tests whose object runs with WhatsApp switched off (the
 * `workers-whatsapp-off` project); every other one runs with it on, as the
 * dev server does, though `cloudflare.config.ts` deploys it off.
 */
const whatsappOffWorkerTests = ["src/organization/whatsapp-off.workers.test.ts"];

/** Better Auth's secret in the Workers tests (`src/test-support/better-auth.ts`). */
const testAuthSecret = "a-test-secret-of-at-least-32-chars";

const testAuthMigrations = await readD1Migrations("./src/server/auth-migrations");

/**
 * The Workers runtime of the organization object's tests: each test file gets
 * real SQLite storage of its own (#131).
 */
function workersRuntime(bindings: Record<string, string> = {}) {
  return [
    sqlAsText,
    cloudflareTest({
      main: "./src/organization/test-worker.ts",
      // The Worker as cloudflare.config.ts declares it, in its `test` mode (ADR-0021).
      config: true,
      // Workers AI is remote only: the tests fake transcription at its port, offline.
      remoteBindings: false,
      // A made-up key, so the objects can seal what the app encrypts (ADR-0008),
      // and Better Auth's migrations, which a test applies to `AUTH_DB`
      // (`src/test-support/better-auth.ts`).
      miniflare: {
        bindings: {
          ORGANIZATION_ENCRYPTION_KEY: btoa("k".repeat(32)),
          WHATSAPP_ENABLED: "true",
          TEST_AUTH_MIGRATIONS: testAuthMigrations,
          ...bindings,
        },
        // underthing's channel does not run beside the tests: they reach the fake
        // one (`fake-channel.test-support.ts`), and this stands in for the binding.
        serviceBindings: { CHANNEL: () => new Response(null, { status: 503 }) },
      },
    }),
  ];
}

export default defineConfig({
  resolve: { tsconfigPaths: true },
  server: { port, strictPort: true },
  envDir: e2eState === undefined ? undefined : false,
  // No app plugins under Vitest: the Worker and Start only serve and build, and
  // in a test run they warn on every file and keep the process from exiting.
  // The Worker runs in workerd (Miniflare in dev), its `ssr` environment.
  plugins: process.env.VITEST
    ? []
    : [
        sqlAsText,
        // Workers AI is remote only, and the dev server runs offline: a voice
        // note there is not transcribed, and waits as one Workers AI could not hear.
        cloudflare({
          viteEnvironment: { name: "ssr" },
          remoteBindings: false,
          persistState: e2eState === undefined ? true : { path: e2eState },
        }),
        tailwindcss(),
        tanstackStart(),
        viteReact(),
      ],

  lint: {
    ignorePatterns: ["dist/**", ".cloudflare/**", ".tanstack/**", ...vendoredSkills, ...generated],
    plugins: ["react", "import", "typescript", "unicorn", "oxc", "promise", "jsx-a11y", "vitest"],
    categories: { correctness: "off" },
    // The style guide's mechanical rules: `@shadcn/lint`, and `ui` for what it
    // does not cover. It reads the components and the theme from components.json.
    // `tests` holds the testing rules, which the test-code override turns on.
    jsPlugins: [
      "@shadcn/lint",
      "./scripts/oxlint-ui-plugin.mjs",
      "./scripts/oxlint-tests-plugin.mjs",
      "./scripts/oxlint-object-plugin.mjs",
      "@nkzw/oxlint-config/quality/index.js",
    ],
    settings: {
      shadcn: {
        note: "A colour, radius or state comes from a token or a variant; className is for layout (docs/agents/style-guide.md). A new token or variant is a product decision: ask before adding one.",
      },
    },
    options: { typeAware: true, typeCheck: true, reportUnusedDisableDirectives: "error" },
    rules: {
      ...Object.fromEntries(correctness.map((rule) => [rule, "error" as const])),
      "shadcn/no-restyle": [
        "error",
        {
          allow: ["layout"],
          // A card's content lays out its children; its padding stays the card's.
          contracts: [{ pattern: "^CardContent$", allow: ["layout", "gap-*"] }],
        },
      ],
      "shadcn/no-raw-colors": "error",
      "shadcn/no-arbitrary-values": "error",
      "shadcn/no-unknown-classes": "error",
      "shadcn/no-inline-styles": "error",
      "shadcn/require-static-classes": "error",
      "quality/no-unknown-returns": "error",
      "quality/no-widen-then-assert": "error",
      "quality/no-chained-type-assertions": "error",
      "quality/no-object-parameters": "error",
      "quality/no-reduce-accumulator-copy": "error",
      "quality/no-reflect-apply": "error",
      "quality/no-reflect-get": "error",
      "quality/no-unknown-type-aliases": "error",
      "oxc/no-accumulating-spread": "error",
      "quality/no-unsafe-dictionary-type": "error",
      "quality/no-known-value-widening": "error",
      "quality/no-array-filter-map": "error",
      "quality/no-conditional-empty-object-spread": "error",
      "object/no-await-in-transaction": "error",
      "ui/alert-structure": "error",
      "ui/edge-tokens": "error",
      "ui/focus-visible": "error",
      "ui/hit-slop": "error",
      "ui/motion-tokens": "error",
      "ui/no-cursor-class": "error",
      "ui/no-icon-stroke": "error",
      "ui/no-key-handler": "error",
      "ui/create-names-thing": "error",
      "ui/no-bare-label": "error",
      "ui/no-conditional-exit-content": "error",
      "ui/no-conditional-overlay": "error",
      "ui/no-tabular-nums": "error",
      "ui/no-em-dash": "error",
      "ui/no-native-date-input": "error",
      "ui/no-raw-date-format": "error",
      "ui/no-raw-empty": "error",
      "ui/no-raw-form": "error",
      "ui/no-raw-form-element": "error",
      "ui/no-raw-page-title": "error",
      "ui/no-raw-table": "error",
      "ui/no-status-column": "error",
      "ui/no-uncontrolled-input": "error",
      "ui/require-no-validate": "error",
      "ui/require-post-method": "error",
      "ui/use-archived-badge": "error",
      "ui/use-option-select": "error",
      "ui/state-colours": "error",
      "no-restricted-imports": [
        "error",
        {
          paths: [effectImports],
          patterns: [alertDialogImports, objectStorageImports, drizzleListImports],
        },
      ],
      "typescript/consistent-type-assertions": ["error", { assertionStyle: "never" }],
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "error",
      "import/no-cycle": "error",
      "typescript/no-floating-promises": ["error", { checkThenables: true }],
      "typescript/no-misused-promises": ["error", { checksVoidReturn: { attributes: false } }],
      "typescript/no-unsafe-argument": "error",
      "typescript/no-unsafe-assignment": "error",
      "typescript/no-unsafe-call": "error",
      "typescript/no-unsafe-member-access": "error",
      "typescript/no-unsafe-return": "error",
      "typescript/no-unnecessary-type-assertion": "error",
      "typescript/no-non-null-assertion": "error",
      "typescript/ban-ts-comment": "error",
      "unicorn/no-abusive-eslint-disable": "error",
      // TanStack Router's redirect and not-found are thrown, as its loaders expect.
      "typescript/only-throw-error": [
        "error",
        {
          allow: [
            {
              from: "package",
              package: "@tanstack/router-core",
              name: ["Redirect", "NotFoundError"],
            },
          ],
        },
      ],
      "preserve-caught-error": "error",
      "no-empty": "error",
      "no-promise-executor-return": "error",
      "prefer-promise-reject-errors": "error",
      "no-warning-comments": "error",
      "typescript/switch-exhaustiveness-check": [
        "error",
        { allowDefaultCaseForExhaustiveSwitch: true, considerDefaultExhaustiveForUnions: false },
      ],
      "no-console": "error",
      "array-callback-return": "error",
      "no-case-declarations": "error",
      "no-extra-bind": "error",
      "no-fallthrough": "error",
      "no-new-wrappers": "error",
      "no-self-compare": "error",
      "no-unexpected-multiline": "error",
      "no-useless-assignment": "error",
      "no-var": "error",
      "prefer-const": "error",
      "import/no-self-import": "error",
      "oxc/approx-constant": "error",
      "oxc/bad-bitwise-operator": "error",
      "oxc/misrefactored-assign-op": "error",
      "promise/no-multiple-resolved": "error",
      "promise/no-return-in-finally": "error",
      "react/checked-requires-onchange-or-readonly": "error",
      "react/jsx-no-comment-textnodes": "error",
      "react/jsx-no-script-url": "error",
      "react/jsx-no-target-blank": "error",
      "react/no-unknown-property": "error",
      "typescript/no-explicit-any": "error",
      "typescript/no-non-null-asserted-nullish-coalescing": "error",
      "typescript/no-unnecessary-type-constraint": "error",
      "typescript/no-unsafe-function-type": "error",
      "typescript/use-unknown-in-catch-callback-variable": "error",
      "unicorn/no-useless-promise-resolve-reject": "error",
      "no-prototype-builtins": "error",
      "prefer-object-has-own": "error",
      "no-array-constructor": "error",
      "no-regex-spaces": "error",
      "typescript/no-import-type-side-effects": "error",
      "typescript/no-require-imports": "error",
      "import/export": "error",
      "react/button-has-type": "error",
      "react/unsupported-syntax": "error",
      "jsx-a11y/alt-text": "error",
      "typescript/return-await": ["error", "error-handling-correctness-only"],
      "no-restricted-globals": ["error", { name: "fetch", message: fetchBan }],
      "no-restricted-properties": [
        "error",
        ...fetchProperties,
        ...sendProperties,
        ...routerProperties,
      ],
    },
    overrides: [
      {
        // The one place the router is invalidated.
        files: ["src/hooks/use-refresh.ts"],
        rules: {
          "no-restricted-properties": ["error", ...fetchProperties, ...sendProperties],
        },
      },
      {
        // The type assertions the ratchet still allows, and the shared utilities that
        // exist to hold one: `pnpm check:type-assertions` keeps this list and the
        // tree in step (docs/agents/coding-standards.md#type-assertions).
        files: [
          ...Object.keys(typeAssertionAllowlist.sharedUtilities),
          ...Object.keys(typeAssertionAllowlist.files),
        ],
        rules: {
          "typescript/consistent-type-assertions": "off",
        },
      },
      {
        // TanStack AI types the AI binding with `@cloudflare/workers-types`, whose `Ai`
        // does not overlap the generated runtime types' (`worker-configuration.d.ts`),
        // so the binding crosses through `unknown` until the two agree.
        files: ["src/organization/transcription.ts"],
        rules: {
          "quality/no-chained-type-assertions": "off",
        },
      },
      {
        // JavaScript declares no types, so the type-aware checks read each value as `any`.
        files: ["**/*.{js,jsx,mjs,cjs}"],
        rules: {
          "typescript/no-unsafe-argument": "off",
          "typescript/no-unsafe-assignment": "off",
          "typescript/no-unsafe-call": "off",
          "typescript/no-unsafe-member-access": "off",
          "typescript/no-unsafe-return": "off",
        },
      },
      {
        // The one place the app logs, and the command-line programs, whose output is
        // what they print.
        files: ["src/lib/log.ts", "scripts/**", "tests/evals/**", "tests/e2e/prepare.ts"],
        rules: {
          "no-console": "off",
        },
      },
      {
        // The modules that own a network boundary, and the operator's scripts.
        files: ["src/lib/password-sign-in.ts", "scripts/**"],
        rules: {
          "no-restricted-globals": "off",
          "no-restricted-properties": ["error", ...sendProperties],
        },
      },
      {
        // The one place a message is sent to Meta, the seam over the channel it sends
        // through, and the fake channels, which stand in for underthing's.
        files: [
          "src/organization/sending.ts",
          "src/organization/whatsapp-cloud.ts",
          "src/organization/fake-channel.test-support.ts",
          "src/dev/fake-channel.test.ts",
        ],
        rules: {
          "no-restricted-properties": ["error", ...fetchProperties],
        },
      },
      {
        // A rule's own source and tests name the classes it rejects; the probes
        // they lint sit in a folder of their own, where the rules stay on.
        files: ["scripts/**", "tests/lint/*.ts"],
        rules: {
          "ui/edge-tokens": "off",
          "ui/focus-visible": "off",
          "ui/motion-tokens": "off",
          "ui/no-cursor-class": "off",
          "ui/no-em-dash": "off",
          "ui/no-tabular-nums": "off",
          "ui/state-colours": "off",
        },
      },
      {
        // A toast keeps the swipe and stack motion shadcn ships for Base UI's toast.
        files: ["src/components/ui/toast.tsx"],
        rules: {
          "ui/motion-tokens": "off",
        },
      },
      {
        // The components own their look, so they style themselves (base-nova
        // writes arbitrary values and sets its own cursors, and a menu's item, which
        // holds the focus while the pointer is on it, styles it with `focus:`, and shadcn sets
        // `tabular-nums` on a count) and
        // wrap the raw elements.
        files: ["src/components/ui/**"],
        rules: {
          "ui/no-cursor-class": "off",
          "ui/focus-visible": "off",
          "ui/no-key-handler": "off",
          "ui/no-tabular-nums": "off",
          "ui/state-colours": "off",
          "shadcn/no-restyle": "off",
          "shadcn/no-arbitrary-values": "off",
          "shadcn/require-static-classes": "off",
          "ui/no-bare-label": "off",
          "ui/no-raw-date-format": "off",
          "ui/no-raw-form-element": "off",
          "ui/no-raw-table": "off",
        },
      },
      {
        // The two places a form is drawn, a page's and a dialog's; the pages that are only their form, with
        // no list to return to; the patient's quick registration, a form of its
        // own inside booking; the reply to a patient, under the conversation it answers;
        // and the sandbox's scenario and patient's message, around its conversation.
        files: [
          "src/components/form-page.tsx",
          "src/components/form-dialog.tsx",
          "src/components/patient-form.tsx",
          "src/routes/ingresar.tsx",
          "src/routes/_app/cambiar-contrasena.tsx",
          "src/routes/_app/disponibilidad/index.tsx",
          "src/routes/_app/conversaciones/-hold.tsx",
          "src/routes/_app/whatsapp/configuracion/prueba.tsx",
          "**/*.test.tsx",
        ],
        rules: {
          "ui/no-raw-form": "off",
          "ui/no-uncontrolled-input": "off",
        },
      },
      {
        // Better Auth's own tables on D1 (ADR-0017): drizzle, but not the object's tables.
        files: ["src/server/auth.ts", "src/server/auth-schema.ts"],
        rules: {
          "no-restricted-imports": [
            "error",
            { paths: [effectImports], patterns: [alertDialogImports, objectTableImports] },
          ],
        },
      },
      {
        // Storage: the object itself, and test code, which builds and reads rows the
        // way the object stores them.
        files: [
          "src/organization/**",
          "**/*.test.{ts,tsx}",
          "**/*.test-support.ts",
          "src/test-support/**",
        ],
        rules: {
          "no-restricted-imports": [
            "error",
            { paths: [effectImports], patterns: [alertDialogImports, drizzleListImports] },
          ],
        },
      },
      {
        // The one home of an effect: a hook with a name. shadcn's own components keep theirs.
        files: ["src/hooks/**", "src/components/ui/**"],
        rules: {
          "no-restricted-imports": [
            "error",
            { patterns: [alertDialogImports, objectStorageImports, drizzleListImports] },
          ],
        },
      },
      {
        // The select every form uses, which passes a default value through for
        // the forms above that the browser submits.
        files: ["src/components/option-select.tsx"],
        rules: {
          "ui/no-uncontrolled-input": "off",
        },
      },
      {
        // The one place a confirmation is drawn, on the ui AlertDialog.
        files: ["src/components/confirm-dialog.tsx"],
        rules: {
          "no-restricted-imports": [
            "error",
            { paths: [effectImports], patterns: [objectStorageImports, drizzleListImports] },
          ],
        },
      },
      {
        // The one place a date is written for a person.
        files: ["src/lib/dates.ts"],
        rules: {
          "ui/no-raw-date-format": "off",
        },
      },
      {
        // The one place a choice from a list is drawn, and the form kit's marked one.
        files: ["src/components/option-select.tsx", "src/components/app-form.tsx"],
        rules: {
          "ui/use-option-select": "off",
        },
      },
      {
        // The one place an empty state is drawn.
        files: ["src/components/empty-state.tsx"],
        rules: {
          "ui/no-raw-empty": "off",
        },
      },
      {
        // The one place a table is drawn.
        files: ["src/components/data-table.tsx"],
        rules: {
          "ui/no-raw-table": "off",
        },
      },
      {
        // The one place a page's title is written.
        files: ["src/components/page-header.tsx"],
        rules: {
          "ui/no-raw-page-title": "off",
        },
      },
      {
        // The organization object's classes. The entry points that take no caller, so
        // `this.as` cannot authorize them: the Durable Object's own handlers (the live
        // channel's socket, whose member the Worker's step in front set, and the
        // alarm); the setup and the dev sign-in's member list, which the Worker calls
        // before anyone signs in (src/server/organization-setup.ts,
        // src/server/sign-in.functions.ts); and the events underthing's channel
        // delivers, which only a Worker bound to this one can call
        // (src/server/channel-delivery.ts, ADR-0019), with the dev seed's own.
        files: ["src/organization/organization*.ts"],
        rules: {
          "object/authorized-methods": [
            "error",
            {
              unauthorized: [
                "fetch",
                "webSocketMessage",
                "alarm",
                "setUp",
                "setUpWithAccount",
                "activeMembers",
                "storeWhatsappEvents",
                "storeRejectedWebhookEvents",
                "deliverChannelEvents",
              ],
            },
          ],
        },
      },
      {
        // Test code: the tests, their support files and the browser suite.
        files: ["**/*.test.{ts,tsx}", "**/*.test-support.ts", "tests/e2e/**"],
        rules: {
          "tests/no-sleep-poll": "error",
          "tests/mock-only-boundaries": ["error", boundaryModules],
          "object/authorized-methods": "off",
          "vitest/require-awaited-expect-poll": "error",
          // Matchers such as `expect.any` are typed `any`.
          "typescript/no-unsafe-argument": "off",
          "typescript/no-unsafe-assignment": "off",
          "typescript/no-unsafe-member-access": "off",
          "typescript/no-non-null-assertion": "off",
        },
      },
      {
        // The browser suite loads a page only once it has hydrated (tests/e2e/README.md).
        files: ["tests/e2e/**"],
        rules: { "tests/no-bare-goto": "error" },
      },
      {
        // The tests' shared support files (docs/agents/coding-standards.md#test-support-files):
        // the mock rule, and the type rules of source code kept.
        files: ["src/test-support/**"],
        rules: {
          "tests/mock-only-boundaries": ["error", boundaryModules],
        },
      },
      {
        // Tests render whatever they need.
        files: ["**/*.test.tsx"],
        rules: {
          "shadcn/no-restyle": "off",
          "ui/no-raw-form-element": "off",
        },
      },
    ],
  },

  fmt: {
    ignorePatterns: ["pnpm-lock.yaml", ".claude/worktrees/**", ...vendoredSkills, ...generated],
    semi: true,
    trailingComma: "all",
    sortPackageJson: false,
  },

  staged: {
    "*": "vp check --fix",
  },

  test: {
    // Vitest's defaults, plus Better Auth's migrations: the tests read them from disk
    // (`testAuthMigrations`), so `--changed` cannot reach them through imports.
    forceRerunTriggers: [
      "**/package.json",
      "**/{vitest,vite}.config.*",
      "**/src/server/auth-migrations/**",
    ],
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: [
            "src/**/*.test.{ts,tsx}",
            "scripts/**/*.test.ts",
            "tests/lint/**/*.test.ts",
            "tests/evals/**/*.test.ts",
          ],
          exclude: ["**/*.workers.test.ts", "node_modules/**"],
          environment: "node",
        },
      },
      {
        extends: true,
        plugins: workersRuntime(),
        test: {
          name: "workers",
          testTimeout: workersTestTimeout,
          include: ["src/**/*.workers.test.ts"],
          exclude: ["node_modules/**", ...betterAuthWorkerTests, ...whatsappOffWorkerTests],
          setupFiles: ["./src/organization/typing-pause.test-support.ts"],
        },
      },
      {
        // As a deployed Worker with Better Auth's secret: the organization's
        // object on Better Auth's accounts, behind Better Auth's own routes.
        extends: true,
        plugins: workersRuntime({ BETTER_AUTH_SECRET: testAuthSecret }),
        test: {
          name: "workers-auth",
          testTimeout: workersTestTimeout,
          include: betterAuthWorkerTests,
          setupFiles: ["./src/organization/typing-pause.test-support.ts"],
        },
      },
      {
        // As the v1 deployment: WhatsApp switched off (`WHATSAPP_ENABLED`).
        extends: true,
        plugins: workersRuntime({ WHATSAPP_ENABLED: "false" }),
        test: {
          name: "workers-whatsapp-off",
          testTimeout: workersTestTimeout,
          include: whatsappOffWorkerTests,
          setupFiles: ["./src/organization/typing-pause.test-support.ts"],
        },
      },
    ],
  },
});
