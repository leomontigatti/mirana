import type { ReactNode } from "react";

import { Card, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";

/** A page outside the app's frame that is one card, such as sign-in, which titles it. */
export const CardPage = (props: { title: string; children: ReactNode }) => (
  <main className="flex min-h-svh items-center justify-center bg-sidebar p-6">
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle render={<h1 />}>{props.title}</CardTitle>
      </CardHeader>
      <CardContent>{props.children}</CardContent>
    </Card>
  </main>
);
