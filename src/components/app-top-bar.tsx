import { useMatches, useRouterState } from "@tanstack/react-router";
import { useContext } from "react";
import type { ComponentType } from "react";

import { sectionOf } from "#/components/app-nav.ts";
import { TopBarSlotsContext } from "#/components/page-header.tsx";
import { TopBar } from "#/components/ui/top-bar.tsx";
import type { Parent } from "#/components/ui/top-bar.tsx";

// The bar atop every page: the section the page sits in, as the menu names it, then the steps a
// page under it declares in its route's `staticData.crumbs`, a component that reads the route's
// own data. A screen on the shared components draws its own bar instead (`hasOwnTopBar`), as the
// pages that failed to load do.

declare module "@tanstack/react-router" {
  interface StaticDataRouteOption {
    /** The steps below the section, ending in the page itself (`PageCrumbs`). */
    crumbs?: ComponentType;
    /** The page draws its own `TopBar`, and the space around what it holds. */
    hasOwnTopBar?: boolean;
  }
}

/** A route's steps below its section, the last one the page itself. */
export function PageCrumbs({ items }: { items: Parent[] }) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const { setStatus, setActions } = useContext(TopBarSlotsContext);
  const steps = [...sectionOf(pathname), ...items];
  return (
    <TopBar
      title={steps.at(-1)?.label}
      parents={steps.slice(0, -1)}
      status={<div ref={setStatus} className="contents" />}
      actions={<div ref={setActions} data-slot="top-bar-actions" className="contents" />}
    />
  );
}

/** Whether the page on screen draws its own bar. */
export const useHasOwnTopBar = () =>
  useMatches({
    select: (matches) =>
      matches.at(-1)?.staticData.hasOwnTopBar === true ||
      matches.some(({ status }) => status === "error" || status === "notFound"),
  });

export function AppTopBar() {
  const deepest = useMatches({ select: (matches) => matches.at(-1) });
  // A page's own steps read its loaded data: none while it loads or after its loader failed.
  const RouteCrumbs = deepest?.status === "success" ? deepest.staticData.crumbs : undefined;
  return RouteCrumbs ? <RouteCrumbs key={deepest?.routeId} /> : <PageCrumbs items={[]} />;
}

/** The steps of a page whose labels never change, as a route's `staticData.crumbs`. */
export function fixedCrumbs(...labels: string[]): ComponentType {
  return function FixedCrumbs() {
    return <PageCrumbs items={labels.map((label) => ({ label }))} />;
  };
}
