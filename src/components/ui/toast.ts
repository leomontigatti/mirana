import { createToaster } from "@ui-sdk/react/toast";
import type { ToastOptions } from "@ui-sdk/react/toast";
import type { ReactNode } from "react";

/** What `Toaster` shows. */
export const toaster = createToaster();

type Options = Pick<ToastOptions<ReactNode>, "action" | "description" | "id">;

const show =
  (type: "error" | "info" | "success" | "warning", duration: number) =>
  (title: string, options?: Options) =>
    toaster({ ...options, title, type, duration });

/**
 * What just happened, from anywhere: a title, and a description when it adds something. A failure
 * is `destructive`, which stays longer. What the user must fix goes in an alert instead.
 */
export const toast = {
  destructive: show("error", 8000),
  info: show("info", 5000),
  success: show("success", 5000),
  warning: show("warning", 5000),
};
