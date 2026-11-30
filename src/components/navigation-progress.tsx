import { useRouterState } from "@tanstack/react-router";

/** A thin bar across the top while a navigation waits on its loaders. */
export function NavigationProgress() {
  const pending = useRouterState({ select: (state) => state.status === "pending" });
  return (
    <div
      aria-hidden
      hidden={!pending}
      className="bg-primary animate-navigation-progress fixed inset-x-0 top-0 z-50 h-0.5 origin-left"
    />
  );
}
