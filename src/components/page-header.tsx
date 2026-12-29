import { createContext, useContext } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";

/** Where a page's status and actions go: the top bar's slots, which it sets as it draws them. */
interface TopBarSlots {
  status: HTMLElement | null;
  actions: HTMLElement | null;
  setStatus: (slot: HTMLElement | null) => void;
  setActions: (slot: HTMLElement | null) => void;
}

const none = () => {};

export const TopBarSlotsContext = createContext<TopBarSlots>({
  status: null,
  actions: null,
  setStatus: none,
  setActions: none,
});

/**
 * What a page shows of itself beyond its name: its record's `status` beside it and its `actions` at
 * the end of the top bar.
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
