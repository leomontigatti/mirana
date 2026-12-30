import type { LucideIcon } from "lucide-react";
import { Children } from "react";
import type { ReactNode } from "react";

import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "#/components/shadcn/empty.tsx";

/**
 * A page or a list with nothing to show. `description` says what would be here,
 * or what to try; `children` are the buttons that fix it, only those the viewer
 * may use.
 */
export function EmptyState(props: {
  icon: LucideIcon;
  title: string;
  description: string;
  children?: ReactNode;
}) {
  const Icon = props.icon;
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Icon />
        </EmptyMedia>
        <EmptyTitle>{props.title}</EmptyTitle>
        <EmptyDescription>{props.description}</EmptyDescription>
      </EmptyHeader>
      {Children.toArray(props.children).length > 0 && (
        <EmptyContent>
          <div className="flex flex-wrap justify-center gap-2">{props.children}</div>
        </EmptyContent>
      )}
    </Empty>
  );
}
