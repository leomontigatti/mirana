# Base-preset lint rules we declined

`vite.config.ts` loads only `@nkzw/oxlint-config`'s `quality` plugin and picks each rule
by hand. It never extends the package's base preset (`index.js`), so a dependency bump
cannot add a rule nobody saw ([validation.md](./validation.md#ownership)). This page records
the decision for each base-preset rule our config leaves out, checked against 3.0.2. Every other
base rule is in `vite.config.ts` under its Oxlint name: `typescript/` for `@typescript-eslint/`,
`import/` for `import-x/`, and `react-hooks/` for the base's `react/rules-of-hooks` and
`react/exhaustive-deps`. When a later version adds a rule, decide on it here before it goes into
the config. The counts are the findings each rule had on this repo in December 2026.

## Covered another way

- `no-implied-eval`: we use `typescript/no-implied-eval`, its type-aware form.
- `no-throw-literal`: covered by `typescript/only-throw-error`.
- `no-undef`, `no-redeclare`: TypeScript reports both in `.ts` files, and the base turns them off there too. The `.mjs` files are not type-checked: the three lint plugins run in their `tests/lint/` tests, `scripts/dependencies/audit.mjs` in its own test, and `scripts/check-dependency-audit.mjs` has no test.
- `no-only-tests/no-only-tests`: `pnpm check:test-edits` fails a branch that adds `.only`.
- The `server/src/...` overrides: these are paths in nkzw's own apps.

## Style taste: nkzw's preference, catches no bug

`typescript/array-type` generic (736), `curly` (151), `unicorn/numeric-separators-style` (101),
`unicorn/consistent-function-scoping` (92), `import/no-namespace` (78; we import `import * as z`),
`unicorn/prefer-string-replace-all` (37), `unicorn/prefer-number-properties` (16),
`unicorn/prefer-import-meta-properties` (10), `unicorn/prefer-string-raw` (3),
`unicorn/prefer-array-index-of` (2), `unicorn/prefer-single-call` (2), `unicorn/prefer-dom-node-append` (1).
These had no findings: `object-shorthand`, `prefer-arrow-callback`, `prefer-rest-params`, `prefer-spread`,
`react/display-name`, `react/no-unescaped-entities`, and `unicorn/`'s `catch-error-name`,
`consistent-empty-array-spread`, `no-hex-escape`, `no-typeof-undefined`, `no-unnecessary-slice-end`,
`prefer-array-flat-map`, `prefer-array-some`, `prefer-at`, `prefer-native-coercion-functions`,
`prefer-node-protocol`, `prefer-optional-catch-binding`, `prefer-string-slice` and `prefer-structured-clone`.

## Wrong for this repo

- `unicorn/prefer-top-level-await` (29): it reads Zod's `.catch(null)` as a promise chain, as in `src/organization/graph-api-answers.ts`.
- `@nkzw/no-instanceof` (8): it flags checks the code needs, such as `submitted instanceof Promise` in `src/routes/_app/horarios/-schedule-form.tsx`.
- `@nkzw/require-use-effect-arguments` (1): effects live only in `src/hooks`, and `useFocusProblem` runs after every render on purpose.
- `unicorn/no-useless-spread` (10): it flags spreads that group values on purpose (see the comment above the correctness list in `vite.config.ts`).
- `unicorn/text-encoding-identifier-case` (1): it asks for `utf8` in the HTML `charSet` meta, where the standard name is `utf-8`.
- `no-warning-comments` on `@nocommit` only: we run the rule with Oxlint's default terms (`todo`, `fixme`, `xxx`) instead, and nobody here marks code `@nocommit`.
- `typescript/no-empty-object-type` (1): `src/worker-env.d.ts` needs its empty interface to merge the app's env into Cloudflare's.

## Low value here

- `eqeqeq` (1): a `== 1` on a number in shadcn's vendored `field.tsx`.
- `unicorn/no-array-fill-with-reference-type` (1): an expected value in a test, which is never changed.
- `react/button-has-type` (1): shadcn's sidebar rail, which sits outside any form.

## Not decided: no findings, and each catches a real bug

`no-prototype-builtins`, `prefer-object-has-own`, `no-array-constructor`, `no-regex-spaces`,
`unicorn/no-magic-array-flat-depth`, `typescript/no-import-type-side-effects`, `typescript/no-require-imports`,
`import/export`, `react/require-render-return`, `react/unsupported-syntax`, `jsx-a11y/alt-text` and
`vitest/require-awaited-expect-poll`. The last two would also need their Oxlint plugins enabled. Each one
waits for its own decision.
