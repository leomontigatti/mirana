import { createIsomorphicFn } from "@tanstack/react-start";
import { getCookie, setCookie } from "@tanstack/react-start/server";

const name = "sidebar_state";
const aYear = 60 * 60 * 24 * 365;

/** Sent back too: Safari drops after seven days a cookie that a script wrote, and not a server's. */
const sentCookie = createIsomorphicFn().server(() => {
  const sent = getCookie(name);
  if (sent === "true" || sent === "false") {
    setCookie(name, sent, { path: "/", maxAge: aYear, sameSite: "lax" });
  }
  return sent;
});

/** Whether this browser left the sidebar folded: the server draws it as it was left. */
export const sidebarStartsFolded = () =>
  typeof document === "undefined"
    ? sentCookie() === "false"
    : document.cookie.split("; ").includes(`${name}=false`);

export function rememberSidebar(isFolded: boolean) {
  document.cookie = `${name}=${String(!isFolded)}; path=/; max-age=${aYear}; samesite=lax`;
}
