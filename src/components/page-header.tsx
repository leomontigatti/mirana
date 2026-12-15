import { createContext, useContext } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";

/** Where a page's status and actions go: the top bar's slots after the breadcrumbs. */
type TopBarSlots = { status: HTMLElement | null; actions: HTMLElement | null };

export const TopBarSlotsContext = createContext<TopBarSlots>({ status: null, actions: null });

/**
 * What a page shows of itself beyond the breadcrumbs, which name it: its record's
 * `status` beside the last step and its `actions` at the end of the top bar.
 */
export function PageHeader(props: { status?: ReactNode; actions?: ReactNode }) {
  const slots = useContext(TopBarSlotsContext);
  return (
    <>
      {props.status && slots.status && createPortal(props.status, slots.status)}
      {props.actions && slots.actions && createPortal(props.actions, slots.actions)}
    </>
  );
}
