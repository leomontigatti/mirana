# shadcn/ui in this repo

Components are shadcn/ui, style `base-nova`: built on Base UI (`@base-ui/react`),
not Radix (ADR-0001), on Tailwind 4 with the `lucide` icon set. The configuration
is `components.json`; `pnpm exec shadcn info --json` prints what the CLI resolves
from it.

- **Components live in `src/components/ui/`**, imported through the `#/components/ui`
  alias. Only the components a screen uses are in the tree: add one when a screen
  needs it, not in advance.
- **A new component is added with the CLI**, `pnpm exec shadcn add <name>`, never written by
  hand. For one already in the tree, `--diff` shows what upstream changed, to read for a fix
  worth applying by hand (below); `--overwrite` is never used, since it discards local edits.
- **Class merging is the `cn` package**, shadcn's own replacement for `clsx` +
  `tailwind-merge`. Components import it as the CLI writes it, `import { cn } from "cn"`,
  so an `add` needs no fix-up; there is no `src/lib/utils.ts`. An item from another
  registry that still imports `cn` from the `utils` alias gets that import pointed at
  `cn`.
- **Check `package.json` after an `add`.** The CLI may install a dependency a component
  needs; it does not remove what it added by mistake. It does not install
  `@base-ui/react` itself.
- **Toasts are the `toast` component**, built on Base UI's Toast like the rest of the
  kit, not shadcn's `sonner` item, which adds the `sonner` and `next-themes` packages.
- **Base UI's API, not Radix's.** Compose with `render`, not `asChild`:
  `<Button nativeButton={false} render={<Link … />}>` (a non-`<button>` element needs
  `nativeButton={false}`), `<DropdownMenuItem render={<Link … />}>`. A menu item takes
  `onClick`, not `onSelect`. `DropdownMenuLabel` must sit inside a `DropdownMenuGroup`,
  or Base UI throws. Base UI's `Button` defaults to `type="button"`: a submit button says
  `type="submit"`.
- **`src/components/ui/` is the repo's fork, never re-synced.** A component file here is
  the repo's version, on the repo's tokens: a component already in the tree is never
  re-added or overwritten from the registry. An upstream fix that matters is applied by
  hand. Record a deliberate divergence from shadcn in a comment at the top of the file,
  with its reason.
- **A new component gets a token pass before it lands.** The CLI writes shadcn's stock
  classes, which `ui/motion-tokens`, `ui/edge-tokens` and `ui/no-cursor-class` reject:
  `pnpm lint` names each one, and each is swapped for its token (Edges and Motion in
  [style-guide.md](./style-guide.md)): `duration-100` for a step of the motion scale and
  `ease-house`; `border-input`, `ring-1 ring-foreground/10` and `shadow-xs` to `shadow-lg`
  for `shadow-edge`, `shadow-popover` or `shadow-primary`; `cursor-default` dropped.
- **The style rules** for how components are used are in [style-guide.md](./style-guide.md).

## ReUI

[ReUI](https://reui.io) is a second registry, `@reui` in `components.json`, served in our
`base-nova` style on Base UI, so its items land on the same primitives and `cn` as the rest.
Its free items (`c-*` examples and the primitives they pull, such as `@reui/filters` or
`@reui/data-grid`) are MIT and need no key.

- **Look in ReUI before building a component shadcn lacks**: a data grid, filters, a date or
  time picker, a stepper, a timeline, a tree. `pnpm exec shadcn search @reui -q <words>` lists
  its items and `pnpm exec shadcn view @reui/<name>` prints one; [reui.io/llms.txt](https://reui.io/llms.txt)
  indexes the docs.
- **Install with ReUI's defaults.** `pnpm exec shadcn add @reui/<name> --diff`, then keep the
  item's structure, classes and motion as it ships, the way a stock shadcn component lands. Its
  own files go in `src/components/reui/`. Its `registryDependencies` name stock components the
  CLI lists as `overwrite` when we already have them (`@reui/filters` lists eight, `button` and
  `popover` among them): keep ours, never `--overwrite`, and check that the item renders on them.
- **Its tokens are in `src/styles.css`** with ReUI's default values: `--info-foreground`,
  `--success-foreground`, `--warning-foreground` and `--invert`. `--info`, `--success`,
  `--warning` and `--destructive-foreground` keep ours: our components write text in them, and
  ReUI's yellow and emerald 500 are 1.9:1 and 2.5:1 on white.
- **Not from ReUI**: its Sonner toasts (toasts are our `toast`, above) and its Phone Input,
  which brings `react-phone-number-input` and `libphonenumber-js` (LEO-44 removes that). Pro
  blocks need a licence key and are not used.
