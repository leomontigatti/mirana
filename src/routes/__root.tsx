import type { QueryClient } from "@tanstack/react-query";
import {
  HeadContent,
  Scripts,
  createRootRouteWithContext,
  useLoaderData,
} from "@tanstack/react-router";
import type { ReactNode } from "react";

import { SignInProvider } from "#/components/sign-in-provider.tsx";
import type { SignInConfig } from "#/components/sign-in-provider.tsx";
import { MissingPage } from "#/components/ui/page-notice.tsx";
import { Toaster } from "#/components/ui/toaster.tsx";
import { getSignInConfig } from "#/server/sign-in.functions.ts";

import appCss from "../styles.css?url";

interface RouterContext {
  queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<RouterContext>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "mirana" },
    ],
    links: [{ rel: "stylesheet", href: appCss }],
  }),
  // Which sign-in the Worker serves does not change while a page is open.
  loader: () => getSignInConfig(),
  shouldReload: false,
  shellComponent: RootDocument,
  notFoundComponent: MissingPage,
});

function RootDocument({ children }: { children: ReactNode }) {
  // Typed as always there, but the document is also drawn when the loader failed, around the error.
  const config: SignInConfig | undefined = useLoaderData({ from: "__root__" });
  return (
    <html lang="es-AR">
      <head>
        <HeadContent />
      </head>
      <body>
        <SignInProvider config={config}>{children}</SignInProvider>
        <Toaster />
        <Scripts />
      </body>
    </html>
  );
}
