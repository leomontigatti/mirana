import { useCallback, useState } from "react";

/**
 * Marks a scrolling box's edges past which content is hidden, `data-hidden-above`
 * and `data-hidden-below`, kept current as it scrolls, resizes or its children
 * change: spread the result on the box.
 */
export function useHiddenEdges<Box extends HTMLElement>(
  /** `inline` for a row that scrolls sideways: its start is what is above. */
  axis: "block" | "inline" = "block",
) {
  const [hidden, setHidden] = useState({ above: false, below: false });
  const ref = useCallback(
    (element: Box) => {
      const update = () => {
        const [scrolled, shown, whole] =
          axis === "block"
            ? [element.scrollTop, element.clientHeight, element.scrollHeight]
            : [element.scrollLeft, element.clientWidth, element.scrollWidth];
        const above = scrolled > 0;
        const below = scrolled + shown < whole - 1;
        setHidden((last) =>
          last.above === above && last.below === below ? last : { above, below },
        );
      };
      const resizes = new ResizeObserver(update);
      const observe = () => {
        resizes.disconnect();
        resizes.observe(element);
        for (const child of element.children) {
          resizes.observe(child);
        }
      };
      const children = new MutationObserver(observe);
      observe();
      children.observe(element, { childList: true });
      element.addEventListener("scroll", update, { passive: true });
      update();
      return () => {
        resizes.disconnect();
        children.disconnect();
        element.removeEventListener("scroll", update);
      };
    },
    [axis],
  );
  return {
    ref,
    "data-hidden-above": hidden.above || undefined,
    "data-hidden-below": hidden.below || undefined,
  };
}
