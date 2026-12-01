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

## ReUI as the reference

[ReUI](https://reui.io)'s free examples are how the app should look. They're built from the
same shadcn components on Base UI, so they're a spec, not code we install: `@reui` in
`components.json` is there to read them. `pnpm exec shadcn search @reui -q <words>` lists
items and `pnpm exec shadcn view @reui/<name>` prints one's source. Copy its look into our
component or composite (a variant, a class, a token) under our lint and type check. Never
`shadcn add @reui/…`.
