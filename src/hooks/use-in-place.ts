import { useRef, useState } from "react";
import { flushSync } from "react-dom";

/**
 * What takes a form's place in its dialog, `null` while the form shows. `back` returns to the form, as
 * it was left, and to what had the focus in it.
 */
export function useInPlace<Shown>() {
  const [shown, setShown] = useState<Shown | null>(null);
  const focused = useRef<Element | null>(null);
  return {
    shown,
    show: (next: Shown) => {
      // Read before the form hides, which takes the focus from it. Asked again, it stays the form's.
      focused.current ??= document.activeElement;
      setShown(next);
    },
    back: () => {
      flushSync(() => setShown(null));
      if (focused.current instanceof HTMLElement) {
        focused.current.focus();
      }
      focused.current = null;
    },
  };
}
