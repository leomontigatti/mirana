import { createContext, use } from "react";
import type { ReactNode } from "react";

import { Card, CardAction, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";

/**
 * PROTOTYPE (#598), never merged: a section inside an accordion item that
 * already names it shows no card and no title, only what it holds and its button.
 */
export const FlatSection = createContext(false);

/** A part of a record's page: its title, the button that changes it, and what it holds. */
export function RecordSection(props: { title: string; action?: ReactNode; children: ReactNode }) {
  if (use(FlatSection)) {
    return (
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        <div className="flex-1">{props.children}</div>
        {props.action}
      </div>
    );
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>{props.title}</CardTitle>
        {props.action && <CardAction>{props.action}</CardAction>}
      </CardHeader>
      <CardContent>{props.children}</CardContent>
    </Card>
  );
}

/** One value of a record, in a `dl`. */
export function Detail(props: { label: string; value: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-muted-foreground text-sm">{props.label}</dt>
      <dd>{props.value}</dd>
    </div>
  );
}
