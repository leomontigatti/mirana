import { Button as ButtonPrimitive } from "@ui-sdk/react/button";
import { ChevronRightIcon } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { ReactElement, ReactNode } from "react";

/** The small records in a card, one under the other. */
export const RecordRows = ({ children }: { children: ReactNode }) => (
  <ul className="flex flex-col gap-2">{children}</ul>
);

interface RecordRowProps {
  icon?: LucideIcon;
  title: ReactNode;
  description?: ReactNode;
  badge?: ReactNode;
  /** What else can be done with it here, such as unlinking it: a button of its own. */
  action?: ReactNode;
}

/**
 * A record that belongs with the page's: any point of its row opens it, `link` its page or `onOpen`
 * its dialog. Its title is the link or button, stretched over the row, so a screen reader hears its
 * name alone and `action` is not inside it.
 */
export const RecordRow = (
  props: RecordRowProps & ({ link: ReactElement } | { onOpen: () => void }),
) => (
  <li className="relative flex items-center gap-2.5 rounded-lg border px-2.5 py-2 text-sm transition-colors motion-reduce:transition-none has-[[data-record-open]:focus-visible]:border-ring has-[[data-record-open]:focus-visible]:ring-3 has-[[data-record-open]:focus-visible]:ring-ring/50 has-[[data-record-open]:hover]:bg-muted">
    {props.icon && (
      <props.icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
    )}
    <div className="min-w-0 flex-1">
      <ButtonPrimitive
        data-record-open=""
        render={"link" in props ? props.link : undefined}
        onClick={"onOpen" in props ? props.onOpen : undefined}
        className="max-w-full truncate text-start font-medium outline-none after:absolute after:inset-0 after:rounded-lg"
      >
        {props.title}
      </ButtonPrimitive>
      {props.description && <p className="truncate text-muted-foreground">{props.description}</p>}
    </div>
    {props.badge}
    <ChevronRightIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
    {props.action && <div className="relative flex">{props.action}</div>}
  </li>
);
