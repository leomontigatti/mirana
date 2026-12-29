import { useState } from "react";

/** A dialog that something on the page opens: `shown` goes to it, `show` to what opens it. */
export function useDialog() {
  const [open, onOpenChange] = useState(false);
  return { show: () => onOpenChange(true), shown: { open, onOpenChange } };
}
