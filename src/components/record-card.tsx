import { ChevronRightIcon, PlusIcon } from "lucide-react";
import type { ReactNode, RefObject } from "react";

import { Button } from "#/components/shadcn/button.tsx";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "#/components/shadcn/card.tsx";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from "#/components/shadcn/item.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/shadcn/tooltip.tsx";

// The cards of a record's read view, and the rows of the small records in them.

/** A part of the record, named by its title, with its one action at the title's right. */
export function RecordCard(props: {
  title: string;
  /** Takes the focus when a dialog's save takes away what opened it. */
  titleRef?: RefObject<HTMLSpanElement | null>;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <span ref={props.titleRef} tabIndex={-1} className="outline-none">
            {props.title}
          </span>
        </CardTitle>
        {props.action && <CardAction>{props.action}</CardAction>}
      </CardHeader>
      <CardContent>{props.children}</CardContent>
    </Card>
  );
}

/** A card's `+`, named by its tooltip. */
export function AddButton(props: { label: string; onClick: () => void }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button variant="ghost" size="icon-sm" aria-label={props.label} onClick={props.onClick} />
        }
      >
        <PlusIcon aria-hidden />
      </TooltipTrigger>
      <TooltipContent>{props.label}</TooltipContent>
    </Tooltip>
  );
}

/** A small record of the card's, whose whole row opens its dialog. */
export function RecordRow(props: { title: ReactNode; description: ReactNode; onOpen: () => void }) {
  return (
    <Item variant="outline" size="sm" render={<button type="button" />} onClick={props.onOpen}>
      <ItemContent>
        <ItemTitle>{props.title}</ItemTitle>
        <ItemDescription>{props.description}</ItemDescription>
      </ItemContent>
      <ItemActions>
        <ChevronRightIcon className="size-4" aria-hidden />
      </ItemActions>
    </Item>
  );
}
