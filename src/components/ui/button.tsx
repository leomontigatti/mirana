import { Button as ButtonPrimitive } from "@ui-sdk/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";
import { LoaderCircleIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

// Look: shadcn/ui's button (MIT, LICENSE-shadcn-ui.txt), with one grey focus ring for every
// variant (red around a control means an error), no movement under reduced motion, and on a
// touch screen an area of up to 44px that never reaches past the 8px between two buttons.

export const buttonVariants = cva(
  [
    "group/button relative inline-flex shrink-0 items-center justify-center rounded-lg border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap outline-none select-none",
    "transition-[color,background-color,border-color,box-shadow,translate] duration-150 motion-reduce:transition-none motion-safe:active:not-aria-[haspopup]:translate-y-px",
    "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50",
    "disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50",
    "aria-invalid:border-destructive not-focus-visible:aria-invalid:ring-3 not-focus-visible:aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:not-focus-visible:aria-invalid:ring-destructive/40",
    "pointer-coarse:after:absolute pointer-coarse:after:inset-x-[clamp(-0.5rem,calc((100%-2.75rem)/2),0px)] pointer-coarse:after:inset-y-[clamp(-0.5rem,calc((100%-2.75rem)/2),0px)] in-data-[slot=button-group]:after:hidden",
    "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  ],
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/80",
        outline:
          "border-border bg-background hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:border-input dark:bg-input/30 dark:hover:bg-input/50",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_5%)] aria-expanded:bg-secondary aria-expanded:text-secondary-foreground",
        ghost:
          "hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50",
        destructive:
          "bg-destructive/10 text-destructive hover:bg-destructive/20 dark:bg-destructive/20 dark:hover:bg-destructive/30",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default:
          "h-8 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        xs: "h-6 gap-1 rounded-[min(var(--radius-md),10px)] px-2 text-xs in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-7 gap-1 rounded-[min(var(--radius-md),12px)] px-2.5 text-[0.8rem] in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-9 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        icon: "size-8",
        "icon-xs":
          "size-6 rounded-[min(var(--radius-md),10px)] in-data-[slot=button-group]:rounded-lg [&_svg:not([class*='size-'])]:size-3",
        "icon-sm":
          "size-7 rounded-[min(var(--radius-md),12px)] in-data-[slot=button-group]:rounded-lg",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

type Variants = VariantProps<typeof buttonVariants>;

/** With `render`, the handler and the children go here, never on the element: there they skip `pending`. */
export interface ButtonProps extends Omit<
  ComponentProps<typeof ButtonPrimitive>,
  "children" | "className"
> {
  children?: ReactNode;
  className?: string;
  /**
   * Its action is running: a spinner takes the label's place, so the width holds. The label
   * still names it, it keeps the focus, and it takes no press. A promise returned from
   * `onClick` does the same until it settles.
   */
  pending?: boolean;
  size?: NonNullable<Variants["size"]>;
  variant?: NonNullable<Variants["variant"]>;
}

export function Button({
  children,
  className,
  disabled = false,
  focusableWhenDisabled,
  pending = false,
  size,
  variant,
  ...props
}: ButtonProps) {
  return (
    <ButtonPrimitive
      className={cn(buttonVariants({ variant, size }), className)}
      disabled={disabled || pending}
      focusableWhenDisabled={pending || focusableWhenDisabled}
      {...props}
      // Left out otherwise, so UI SDK can set it while a promise runs.
      {...(pending && { "aria-busy": true })}
    >
      {(state) =>
        pending || state.pending ? (
          <>
            <span className="inline-flex items-center gap-[inherit] opacity-0">{children}</span>
            <span aria-hidden="true" className="absolute inset-0 flex items-center justify-center">
              <LoaderCircleIcon
                data-slot="spinner"
                className="animate-spin motion-reduce:animate-none"
              />
            </span>
          </>
        ) : (
          children
        )
      }
    </ButtonPrimitive>
  );
}
