# shadcn/ui in this repo

**On its way out** ([ADR-0001](../adr/0001-stack.md), 2026-12-29). The screens move, an area at a
time, to the components every sibling project shares, in `src/components/ui/`; what is here serves
the screens that have not moved yet. Add no component to it and start no screen on it: build on the
shared ones, by [ui-guide.md](./ui-guide.md) and [ui-forms.md](./ui-forms.md). A component goes with the
last screen that uses it.

Components are shadcn/ui, style `base-nova`: built on Base UI (`@base-ui/react`),
not Radix (ADR-0001), on Tailwind 4 with the `lucide` icon set. The configuration
is `components.json`; `pnpm exec shadcn info --json` prints what the CLI resolves
from it.

- **Components live in `src/components/shadcn/`**, imported through the `#/components/shadcn`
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
- **Base UI's API, not Radix's.** Compose with `render`, not `asChild`:
  `<Button nativeButton={false} render={<Link … />}>` (a non-`<button>` element needs
  `nativeButton={false}`), `<DropdownMenuItem render={<Link … />}>`. A menu item takes
  `onClick`, not `onSelect`. `DropdownMenuLabel` must sit inside a `DropdownMenuGroup`,
  or Base UI throws. Base UI's `Button` defaults to `type="button"`: a submit button says
  `type="submit"`.
- **`src/components/shadcn/` is the repo's fork, never re-synced.** A component file here is
  the repo's version, on the repo's tokens: a component already in the tree is never
  re-added or overwritten from the registry. An upstream fix that matters is applied by
  hand. Record a deliberate divergence from shadcn in a comment at the top of the file,
  with its reason.
- **A new component keeps shadcn's edges, motion and cursors.** Its stock `border-input`,
  `ring-1 ring-foreground/10`, `shadow-xs` to `shadow-lg` and `duration-100` pass
  `ui/edge-tokens` and `ui/motion-tokens` (Edges and Motion in [style-guide.md](./style-guide.md)),
  and `pnpm lint` names what is off those scales. Its `cursor-default` goes, so the pointer rule
  in `src/styles.css` applies; `ui/no-cursor-class` is off in `src/components/shadcn`.
- **The style rules** for how components are used are in [style-guide.md](./style-guide.md).
