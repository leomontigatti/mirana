import { useEffect, useRef } from "react";

/**
 * The form's ref: after a submit found what is `wrong`, the focus goes to the first field with a
 * problem, or with none, and when it `hasFailed`, to the alert that says what happened.
 */
export function useFocusFirstProblem(wrong: { readonly size: number }, hasFailed = false) {
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (wrong.size === 0 && !hasFailed) {
      return;
    }
    const field = form.current?.querySelector<HTMLElement>("[aria-invalid=true]");
    const target = field ?? form.current?.querySelector<HTMLElement>("[role=alert]");
    if (target && !field) {
      target.tabIndex = -1;
    }
    target?.focus();
  }, [wrong, hasFailed]);
  return form;
}
