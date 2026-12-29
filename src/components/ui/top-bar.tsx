import { Link } from "@tanstack/react-router";
import type { LinkProps } from "@tanstack/react-router";
import { Button as ButtonPart } from "@ui-sdk/react/button";
import { ArrowLeftIcon, ChevronRightIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "#/components/ui/button.tsx";
import { IconTooltip } from "#/components/ui/icon-tooltip.tsx";
import { MenuButton } from "#/components/ui/sidebar.tsx";

/** What the page is in: a list, which `to` opens, or a folder of the menu, which is no page. */
export interface Parent {
  label: string;
  to?: LinkProps["to"];
  params?: LinkProps["params"];
}

/**
 * The bar at the top of a page, which names it: the menu's button, what the page is in, its
 * `title`, the record's `status` beside it, and the `actions` on the whole page at its end. On a
 * phone, a page inside a list has an arrow back to it in place of the menu's button.
 * Look: shadcn/ui's breadcrumb (MIT, LICENSE-shadcn-ui.txt).
 */
export function TopBar(props: {
  title?: ReactNode;
  parents?: readonly Parent[];
  status?: ReactNode;
  actions?: ReactNode;
}) {
  const { parents = [] } = props;
  const back = parents.findLast(({ to }) => to !== undefined);
  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
      {back && (
        <IconTooltip
          label={`Volver a ${back.label}`}
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Volver a ${back.label}`}
              className="-ml-1 md:hidden"
              render={<Link to={back.to} params={back.params} activeOptions={{ exact: true }} />}
            />
          }
        >
          <ArrowLeftIcon aria-hidden="true" />
        </IconTooltip>
      )}
      <MenuButton className={back && "max-md:hidden"} />
      {(props.title || parents.length > 0) && (
        <span aria-hidden="true" className={`h-4 w-px bg-border ${back ? "max-md:hidden" : ""}`} />
      )}
      {parents.length > 0 && (
        <nav
          aria-label="Dónde está esta página"
          className={`min-w-0 shrink-3 text-sm text-muted-foreground ${back ? "max-md:hidden" : ""}`}
        >
          <ol className="flex min-w-0 items-center gap-1.5">
            {parents.map(({ label, to, params }) => (
              <li key={label} className="flex min-w-11 items-center gap-1.5">
                {to === undefined ? (
                  <span className="max-w-48 truncate">{label}</span>
                ) : (
                  <ButtonPart
                    className="max-w-48 truncate rounded-sm outline-none transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
                    render={<Link to={to} params={params} activeOptions={{ exact: true }} />}
                  >
                    {label}
                  </ButtonPart>
                )}
                <ChevronRightIcon aria-hidden="true" className="size-3.5 shrink-0" />
              </li>
            ))}
          </ol>
        </nav>
      )}
      {props.title && <h1 className="min-w-0 truncate text-sm font-medium">{props.title}</h1>}
      {props.status && <div className="flex shrink-0 items-center gap-2">{props.status}</div>}
      {props.actions && <div className="ml-auto flex shrink-0 gap-2">{props.actions}</div>}
    </header>
  );
}
