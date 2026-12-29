import { ArrowLeftIcon, PanelRightIcon } from "lucide-react";
import type { ReactElement, ReactNode } from "react";

import { Button } from "#/components/ui/button.tsx";
import { ContactAvatar } from "#/components/ui/contact-avatar.tsx";
import { IconTooltip } from "#/components/ui/icon-tooltip.tsx";
import { Sheet, SheetContent, SheetHeader, SheetTrigger } from "#/components/ui/sheet.tsx";

/** Who the open conversation is with; on a phone, `back` returns to the list. */
export const ChatHeader = (props: {
  back: ReactElement;
  name: string | null;
  title: string;
  badge?: ReactNode;
  /** `ChatDetailsButton`, then the conversation's menu. */
  actions: ReactNode;
}) => (
  <header className="flex h-14 shrink-0 items-center gap-3 border-b px-3">
    <IconTooltip
      label="Volver a las conversaciones"
      render={
        <Button
          variant="ghost"
          size="icon"
          className="md:hidden"
          aria-label="Volver a las conversaciones"
          render={props.back}
        />
      }
    >
      <ArrowLeftIcon aria-hidden="true" />
    </IconTooltip>
    <ContactAvatar name={props.name} />
    <h2 className="flex min-w-0 flex-1 items-center gap-2 text-sm font-medium">
      <span className="truncate">{props.title}</span>
      {props.badge}
    </h2>
    <div className="flex items-center gap-1">{props.actions}</div>
  </header>
);

/** What is known of the contact, in a column beside the chat from 1280px. */
export const ChatDetails = (props: { title: string; children: ReactNode }) => (
  <aside
    aria-label={props.title}
    className="hidden w-72 shrink-0 flex-col overflow-y-auto border-l xl:flex"
  >
    <h2 className="sticky top-0 z-10 flex h-14 shrink-0 items-center border-b bg-background px-4 text-sm font-medium">
      {props.title}
    </h2>
    <div className="p-4">{props.children}</div>
  </aside>
);

/** The same in a sheet over the chat, on a screen with no place for the column. */
export const ChatDetailsButton = (props: { label: string; title: string; children: ReactNode }) => (
  <Sheet>
    <IconTooltip
      label={props.label}
      render={
        <SheetTrigger
          render={
            <Button variant="ghost" size="icon" className="xl:hidden" aria-label={props.label} />
          }
        />
      }
    >
      <PanelRightIcon aria-hidden="true" />
    </IconTooltip>
    <SheetContent>
      <SheetHeader title={props.title} />
      <div className="overflow-y-auto p-4">{props.children}</div>
    </SheetContent>
  </Sheet>
);
