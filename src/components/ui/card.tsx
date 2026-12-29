import { mergeProps, renderElement, type RenderProp } from "@ui-sdk/react/primitive";
import { cn } from "cn";
import type { ComponentProps } from "react";

// Look: shadcn/ui's card (MIT, LICENSE-shadcn-ui.txt). It does not clip what overflows, which
// would keep a form page's footer from sticking to the window, and the footer is solid, so the
// form that scrolls under it stays hidden.

export function Card({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="card"
      className={cn(
        "flex flex-col gap-(--card-spacing) rounded-xl bg-card py-(--card-spacing) text-sm text-card-foreground ring-1 ring-foreground/10 [--card-spacing:--spacing(4)] has-data-[slot=card-footer]:pb-0",
        className,
      )}
      {...props}
    />
  );
}

export function CardHeader({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="card-header"
      className={cn(
        "grid auto-rows-min items-start gap-1 px-(--card-spacing) has-data-[slot=card-action]:grid-cols-[1fr_auto] has-data-[slot=card-description]:grid-rows-[auto_auto]",
        className,
      )}
      {...props}
    />
  );
}

/** A heading: `h2`, or `render={<h1 />}` when the card is the whole page and its title names it. */
export function CardTitle({
  className,
  render,
  ...props
}: ComponentProps<"h2"> & { render?: RenderProp<{ slot: "card-title" }> }) {
  return renderElement(
    "h2",
    mergeProps(
      { "data-slot": "card-title" },
      { className: cn("text-base leading-snug font-medium", className) },
      props,
    ),
    render,
    { slot: "card-title" },
  );
}

export function CardDescription({ className, ...props }: ComponentProps<"p">) {
  return (
    <p
      data-slot="card-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  );
}

/** The card's one action, at the title's right. */
export function CardAction({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="card-action"
      className={cn("col-start-2 row-span-2 row-start-1 self-start justify-self-end", className)}
      {...props}
    />
  );
}

export function CardContent({ className, ...props }: ComponentProps<"div">) {
  return (
    <div data-slot="card-content" className={cn("px-(--card-spacing)", className)} {...props} />
  );
}

export function CardFooter({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="card-footer"
      className={cn(
        "flex items-center rounded-b-xl border-t bg-card p-(--card-spacing)",
        className,
      )}
      {...props}
    />
  );
}
