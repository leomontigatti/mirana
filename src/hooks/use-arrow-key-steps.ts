import { useEffect } from "react";

/**
 * PROTOTYPE (prototype/tanstack-db-calendar): the left and right arrow keys,
 * anywhere but a field, step the prototype switcher.
 */
export function useArrowKeySteps(onStep: (step: -1 | 1) => void) {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const { target } = event;
      if (
        target instanceof Element &&
        target.closest("input, textarea, select, [contenteditable]")
      ) {
        return;
      }
      if (event.key === "ArrowLeft") {
        onStep(-1);
      } else if (event.key === "ArrowRight") {
        onStep(1);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onStep]);
}
