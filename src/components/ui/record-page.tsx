import { Link } from "@tanstack/react-router";
import type { LinkProps } from "@tanstack/react-router";
import { Button as ButtonPart } from "@ui-sdk/react/button";
import { EllipsisIcon, PencilIcon } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "#/components/ui/button.tsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { TopBar } from "#/components/ui/top-bar.tsx";
import type { Parent } from "#/components/ui/top-bar.tsx";

// What a list of records and a record's own page are made of.

/** A list's page: its name and its create in the top bar, and under it the `DataTable`. */
export const ListPage = (props: {
  title: string;
  /** What the list is in, such as the person whose schedules it lists. */
  parent?: Parent;
  action?: ReactNode;
  children: ReactNode;
}) => (
  <>
    <TopBar title={props.title} parents={props.parent && [props.parent]} actions={props.action} />
    <div className="flex flex-1 flex-col gap-4 p-4 has-data-[slot=empty]:pb-4 pb-20">
      {props.children}
    </div>
  </>
);

/** The page's main action: on a phone, or below 64rem on a page inside a list, its icon alone, with a tooltip. */
export const HeaderButton = (props: {
  icon: LucideIcon;
  label: string;
  variant?: "default" | "outline";
  disabled?: boolean;
  onClick: () => void;
}) => (
  <Tooltip>
    <TooltipTrigger
      render={
        <Button
          variant={props.variant}
          aria-label={props.label}
          disabled={props.disabled}
          onClick={props.onClick}
        />
      }
    >
      <props.icon aria-hidden="true" />{" "}
      <span className="max-sm:hidden max-lg:group-data-inside/bar:hidden">{props.label}</span>
    </TooltipTrigger>
    <TooltipContent className="lg:hidden">{props.label}</TooltipContent>
  </Tooltip>
);

/** What else can be done from a record's page: `children` are `DropdownMenuItem`s, each with an icon. */
export const ActionsMenu = ({ children }: { children: ReactNode }) => (
  <DropdownMenu>
    <Tooltip>
      <TooltipTrigger render={<DropdownMenuTrigger render={<Button variant="outline" />} />}>
        <EllipsisIcon aria-hidden="true" />{" "}
        <span className="max-sm:sr-only max-lg:group-data-inside/bar:sr-only">Acciones</span>
      </TooltipTrigger>
      <TooltipContent className="lg:hidden">Acciones</TooltipContent>
    </Tooltip>
    <DropdownMenuContent align="end">{children}</DropdownMenuContent>
  </DropdownMenu>
);

/** A `RecordCard`'s action, which opens the dialog that edits it. */
export const EditButton = ({ onClick }: { onClick: () => void }) => (
  <Button variant="ghost" size="sm" onClick={onClick}>
    <PencilIcon aria-hidden="true" /> Editar
  </Button>
);

/** A record's page: its top bar, an `alert`, and its cards in a wide column and a narrow one. */
export const RecordPage = (props: {
  title: ReactNode;
  parent: Parent;
  status?: ReactNode;
  alert?: ReactNode;
  actions?: ReactNode;
  /** The narrow column, at the end; on a phone, first unless `mainFirst`. */
  side?: ReactNode;
  mainFirst?: boolean;
  children: ReactNode;
}) => (
  <>
    <TopBar
      title={props.title}
      parents={[props.parent]}
      status={props.status}
      actions={props.actions}
    />
    <div className="flex flex-col gap-4 p-4 pb-20">
      {props.alert}
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-3 lg:items-start">
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-2">{props.children}</div>
        {props.side && (
          <div className={`flex flex-col gap-4 lg:order-none ${props.mainFirst ? "" : "-order-1"}`}>
            {props.side}
          </div>
        )}
      </div>
    </div>
  </>
);

/** A record's name in its list, which opens it. */
export const RecordLink = (props: LinkProps & { children: ReactNode }) => {
  const { children, ...to } = props;
  return (
    <ButtonPart
      render={<Link {...to} />}
      className="text-start font-medium underline-offset-4 hover:underline"
    >
      {children}
    </ButtonPart>
  );
};

/** What is known, or in muted text that it is not. */
export const orMissing = (text: string | null, missing: string) =>
  text ?? <span className="text-muted-foreground">{missing}</span>;
