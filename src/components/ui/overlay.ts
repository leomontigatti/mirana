// What every window over the page is made of. Look: shadcn/ui's dialog (MIT,
// LICENSE-shadcn-ui.txt), entering and leaving in 100ms.

/** The dim behind it. */
export const backdropClassName =
  "fixed inset-0 z-50 bg-black/10 transition-opacity duration-100 supports-backdrop-filter:backdrop-blur-xs motion-reduce:transition-none data-ending-style:opacity-0 data-starting-style:opacity-0";

/** A window in the middle of the screen. */
export const centredClassName =
  "fixed top-1/2 left-1/2 z-50 w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 rounded-xl bg-popover text-sm text-popover-foreground ring-1 ring-foreground/10 outline-none transition-[opacity,scale,translate] duration-100 motion-reduce:transition-none data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0";

/** The buttons at its end: opaque, for what scrolls under them. On a phone, one on top of the other. */
export const footerClassName =
  "flex flex-col-reverse gap-2 border-t bg-[color-mix(in_oklch,var(--muted)_50%,var(--popover))] p-4 sm:flex-row sm:items-center sm:justify-end";
