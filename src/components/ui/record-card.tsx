import type { ReactNode } from "react";

import { Card, CardAction, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";

/** A part of a record's page: its title, at most one action, and what it holds. */
export const RecordCard = (props: { title: string; action?: ReactNode; children: ReactNode }) => (
  <Card>
    <CardHeader>
      <CardTitle>{props.title}</CardTitle>
      {props.action && <CardAction>{props.action}</CardAction>}
    </CardHeader>
    <CardContent>{props.children}</CardContent>
  </Card>
);
