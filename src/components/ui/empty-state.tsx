import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

// Look: shadcn/ui's empty (MIT, LICENSE-shadcn-ui.txt).

/** A page or a list with nothing to show; `children` are the buttons that say what to do next. */
export const EmptyState = (props: {
  /** The one the menu gives the concept. */
  icon: LucideIcon;
  title: string;
  description: string;
  /** It is the whole page: its title is the page's heading. */
  isPage?: boolean;
  children?: ReactNode;
}) => (
  <div
    data-slot="empty"
    className="flex w-full min-w-0 flex-1 flex-col items-center justify-center gap-4 rounded-xl border border-dashed p-6 text-center text-sm text-balance"
  >
    <div className="flex max-w-sm flex-col items-center gap-2">
      <div className="mb-2 flex size-8 items-center justify-center rounded-lg bg-muted">
        <props.icon aria-hidden="true" className="size-4" />
      </div>
      {props.isPage ? (
        <h1 className="font-medium">{props.title}</h1>
      ) : (
        <p className="font-medium">{props.title}</p>
      )}
      <p className="text-muted-foreground">{props.description}</p>
    </div>
    {props.children && <div className="flex flex-wrap justify-center gap-2">{props.children}</div>}
  </div>
);
