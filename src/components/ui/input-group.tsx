import { InputGroup as InputGroupPrimitive, Input as InputPrimitive } from "@ui-sdk/react/input";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";
import type { ComponentProps } from "react";

import { Button } from "#/components/ui/button.tsx";
import { useFieldRequired } from "#/components/ui/field-required.ts";
import { inputClassName } from "#/components/ui/input.tsx";
import type { InputProps } from "#/components/ui/input.tsx";
import { Textarea } from "#/components/ui/textarea.tsx";

// Look: shadcn/ui's input group (MIT, LICENSE-shadcn-ui.txt): one border around a field and what goes
// with it, such as an icon or a button. The group draws the focus and the error of the field in it,
// never of one in a panel opened from it. It looks disabled only when its field is, not a button.

/** What a field in a group drops of its own look, for another control placed in one. */
export const inputGroupControlClassName =
  "h-auto flex-1 self-stretch rounded-none border-0 bg-transparent focus-visible:ring-0 disabled:bg-transparent not-focus-visible:aria-invalid:ring-0 dark:bg-transparent dark:disabled:bg-transparent";

export type InputGroupProps = Omit<ComponentProps<typeof InputGroupPrimitive>, "className"> & {
  className?: string;
};

export function InputGroup({ className, ...props }: InputGroupProps) {
  return (
    <InputGroupPrimitive
      role="group"
      className={cn(
        "group/input-group relative flex h-8 w-full min-w-0 items-center rounded-lg border border-input transition-colors duration-150 dark:bg-input/30",
        "has-[>[data-align^=block]]:h-auto has-[>[data-align^=block]]:flex-col has-[>textarea]:h-auto",
        "has-[>[data-align=inline-end]]:[&>input]:pr-1.5 has-[>[data-align=inline-start]]:[&>input]:pl-1.5",
        "has-[>:is(input,textarea):disabled]:bg-input/50 has-[>:is(input,textarea):disabled]:opacity-50",
        "has-[>:is(input,textarea)[aria-invalid=true]]:border-destructive has-[>:is(input,textarea)[aria-invalid=true]]:not-has-[>:is(input,textarea):focus-visible]:ring-3 has-[>:is(input,textarea)[aria-invalid=true]]:ring-destructive/20 dark:has-[>:is(input,textarea)[aria-invalid=true]]:ring-destructive/40",
        "has-[>:is(input,textarea):focus-visible]:ring-3 has-[>:is(input,textarea):focus-visible]:ring-ring/50 has-[>:is(input,textarea):focus-visible]:not-has-[>:is(input,textarea)[aria-invalid=true]]:border-ring",
        className,
      )}
      {...props}
    />
  );
}

const addonVariants = cva(
  "flex h-auto cursor-text items-center justify-center gap-2 py-1.5 text-sm font-medium text-muted-foreground select-none [&>svg:not([class*='size-'])]:size-4",
  {
    variants: {
      align: {
        "inline-start": "order-first pl-2 has-[>button]:-ml-1",
        "inline-end": "order-last pr-2 has-[>button]:-mr-1",
        "block-start": "order-first w-full justify-start px-2.5 pt-2",
        "block-end": "order-last w-full justify-start px-2.5 pb-2",
      },
    },
    defaultVariants: { align: "inline-start" },
  },
);

/** Icons, text or buttons at one side of the field. A press on it goes to the field. */
export function InputGroupAddon({
  className,
  align = "inline-start",
  ...props
}: ComponentProps<"div"> & { align?: NonNullable<VariantProps<typeof addonVariants>["align"]> }) {
  return (
    <div
      data-slot="input-group-addon"
      data-align={align}
      className={cn(addonVariants({ align }), className)}
      {...props}
    />
  );
}

export const inputGroupButtonVariants = cva("", {
  variants: {
    size: {
      xs: "h-6 gap-1 rounded-[calc(var(--radius)-3px)] px-1.5",
      "icon-xs": "size-6 rounded-[calc(var(--radius)-3px)] [&_svg:not([class*='size-'])]:size-4",
      "icon-sm": "size-8",
    },
  },
  defaultVariants: { size: "xs" },
});

export function InputGroupButton({
  className,
  size = "xs",
  variant = "ghost",
  type = "button",
  ...props
}: Omit<ComponentProps<typeof Button>, "size"> & {
  size?: NonNullable<VariantProps<typeof inputGroupButtonVariants>["size"]>;
}) {
  return (
    <Button
      type={type}
      size={size}
      variant={variant}
      className={cn(inputGroupButtonVariants({ size }), className)}
      {...props}
    />
  );
}

export function InputGroupText({ className, ...props }: ComponentProps<"span">) {
  return (
    <span
      className={cn("flex items-center gap-2 text-sm text-muted-foreground", className)}
      {...props}
    />
  );
}

/** The group's field. One that cannot change is an `Input`, which draws its own lock. */
export function InputGroupInput({ className, required, ...props }: Omit<InputProps, "readOnly">) {
  const fieldRequired = useFieldRequired();
  return (
    <InputPrimitive
      className={cn(inputClassName, inputGroupControlClassName, className)}
      required={required ?? fieldRequired}
      {...props}
    />
  );
}

export function InputGroupTextarea({ className, ...props }: ComponentProps<typeof Textarea>) {
  return (
    <Textarea
      className={cn(inputGroupControlClassName, "max-h-40 min-h-0 resize-none", className)}
      {...props}
    />
  );
}
