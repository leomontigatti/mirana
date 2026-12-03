import { createContext, useContext } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * Where a page's status and actions go: the top bar's slots after the
 * breadcrumbs, or `inline` beside what the page shows, as on `/dev/patrones`,
 * where several forms share one page.
 */
type TopBarSlots = { status: HTMLElement | null; actions: HTMLElement | null } | "inline";

export const TopBarSlotsContext = createContext<TopBarSlots>({ status: null, actions: null });

/**
 * What a page shows of itself beyond the breadcrumbs, which name it: its record's
 * `status` beside the last step and its `actions` at the end of the top bar, and
 * a `description` that tells something of the record, under the top bar.
 */
export function PageHeader(props: {
  status?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  const slots = useContext(TopBarSlotsContext);
  if (slots === "inline") {
    return (
      <>
        <div className="flex flex-wrap items-center gap-2 empty:hidden">
          {props.status}
          {props.actions && <div className="ml-auto flex items-center gap-2">{props.actions}</div>}
        </div>
        {props.description}
      </>
    );
  }
  return (
    <>
      {props.status && slots.status && createPortal(props.status, slots.status)}
      {props.actions && slots.actions && createPortal(props.actions, slots.actions)}
      {props.description}
    </>
  );
}
