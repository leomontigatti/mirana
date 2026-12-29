// The panel of anything that opens over the page from a control. Look: shadcn/ui's popover (MIT,
// LICENSE-shadcn-ui.txt). It grows from what opened it and fades, in 100ms.
export const popupClassName =
  "z-50 max-w-(--available-width) origin-(--transform-origin) rounded-lg bg-popover text-popover-foreground shadow-md ring-1 ring-foreground/10 outline-none transition-[opacity,scale] duration-100 motion-reduce:transition-none data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0";

/** One choice in a list that opens from a control. */
export const optionClassName =
  "relative flex w-full items-center gap-2 rounded-md py-1 pr-8 pl-1.5 text-sm outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 data-highlighted:bg-accent data-highlighted:text-accent-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4";

/** The tick at the end of the chosen one. */
export const optionTickClassName =
  "absolute right-2 flex size-4 items-center justify-center pointer-events-none";

/** What an icon button does, over it. */
export const tooltipClassName =
  "z-50 w-fit max-w-xs origin-(--transform-origin) rounded-md bg-foreground px-3 py-1.5 text-xs text-background transition-[opacity,scale] duration-100 motion-reduce:transition-none data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0";
