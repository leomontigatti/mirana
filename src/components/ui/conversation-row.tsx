import { Button as ButtonPrimitive } from "@ui-sdk/react/button";
import { cn } from "cn";
import type { ReactElement, ReactNode } from "react";

import { Badge } from "#/components/ui/badge.tsx";
import { ContactAvatar } from "#/components/ui/contact-avatar.tsx";

/** The conversations of an inbox, one under the other, scrolling on their own. */
export const ConversationRows = ({ children }: { children: ReactNode }) => (
  <ul className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto p-2 pt-0">{children}</ul>
);

/** One conversation: who it is with, what was last said and when. The whole row opens it. */
export const ConversationRow = (props: {
  link: ReactElement;
  /** `null` for a contact with no name: `title` is then their phone. */
  name: string | null;
  title: string;
  /** The last message in one line, after its status when it is ours. */
  preview: string;
  status?: ReactNode;
  /** The hour today, else the day. */
  time: string;
  unread: number;
  badges?: ReactNode;
}) => (
  <li>
    <ButtonPrimitive
      render={props.link}
      className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-start text-sm transition-colors duration-150 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset motion-reduce:transition-none aria-[current=page]:bg-muted"
    >
      <ContactAvatar name={props.name} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className={cn("truncate", props.unread > 0 ? "font-semibold" : "font-medium")}>
          {props.title}
        </span>
        <span className="flex items-center gap-1.5 text-xs leading-5 text-muted-foreground">
          {props.status}
          <span className="truncate">{props.preview}</span>
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-0.5 self-start">
        <span className="text-xs leading-5 text-muted-foreground">{props.time}</span>
        <span className="flex h-5 items-center gap-1">
          {props.badges}
          {props.unread > 0 && (
            <Badge variant="primary">
              {props.unread}
              <span className="sr-only"> sin leer</span>
            </Badge>
          )}
        </span>
      </span>
    </ButtonPrimitive>
  </li>
);
