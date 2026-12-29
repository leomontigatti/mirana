import {
  Field as FieldPrimitive,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldLegend,
  FieldSet as FieldSetPrimitive,
} from "@ui-sdk/react/field";
import { cn } from "cn";
import { CircleAlertIcon, TriangleAlertIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

import { FieldRequiredContext } from "#/components/ui/field-required.ts";

// Look: shadcn/ui's field (MIT, LICENSE-shadcn-ui.txt), as one component: the label, the control and
// the lines under it, always in that order. UI SDK ties them together by id. Whoever holds the form
// checks it on submit and passes the `problem`; the browser's own checks never show.

/** Of twelve columns, `quarter` takes three, `third` four, `half` six, `full` the row; see `FieldGrid`. */
export type FieldSize = "quarter" | "third" | "half" | "full";

interface FieldPlace {
  size?: FieldSize;
  /** It starts a new subject, so it starts a new row. */
  startsRow?: boolean;
}

interface FieldLines {
  /** A rule needed while typing. */
  hint?: ReactNode;
  /** Something to look at twice, such as a likely duplicate, which stops nothing. */
  warning?: ReactNode;
  /** Why it cannot be saved as it is. */
  problem?: ReactNode;
}

export interface FieldProps extends FieldPlace, FieldLines {
  label: string;
  /** Says `Opcional`. Without it the control is required, unless it says otherwise itself. */
  optional?: boolean;
  /** One control, which takes the label's name: an `Input`, `Select`, `Combobox`, `DateInput`… */
  children: ReactNode;
  className?: string;
}

const placeAttributes = ({ size = "full", startsRow }: FieldPlace) => ({
  "data-size": size,
  "data-starts-row": startsRow ? "" : undefined,
});

const Optional = () => (
  <span className="text-sm leading-snug font-normal text-muted-foreground">Opcional</span>
);

function Line(props: { icon: typeof CircleAlertIcon; children: ReactNode }) {
  return (
    <span className="flex items-start gap-1.5">
      <props.icon aria-hidden="true" className="mt-0.75 size-3.5 shrink-0" />
      <span className="min-w-0">{props.children}</span>
    </span>
  );
}

function Lines({ hint, warning }: Pick<FieldLines, "hint" | "warning">) {
  return (
    <>
      {hint && (
        <FieldDescription className="text-sm text-muted-foreground">{hint}</FieldDescription>
      )}
      {warning && (
        <FieldDescription className="text-sm text-warning-foreground">
          <Line icon={TriangleAlertIcon}>{warning}</Line>
        </FieldDescription>
      )}
    </>
  );
}

const ProblemLine = (props: { children: ReactNode }) => (
  <Line icon={CircleAlertIcon}>{props.children}</Line>
);

export function Field(props: FieldProps) {
  const { label, optional = false, problem, children, className } = props;
  return (
    <FieldPrimitive
      invalid={Boolean(problem)}
      className={cn("group/field flex w-full min-w-0 flex-col gap-2", className)}
      {...placeAttributes(props)}
    >
      <div className="flex items-baseline justify-between gap-2">
        <FieldLabel className="text-sm leading-snug font-medium select-none group-data-disabled/field:opacity-50 group-has-[[readonly],[data-readonly]]/field:text-muted-foreground data-invalid:text-destructive">
          {label}
        </FieldLabel>
        {optional && <Optional />}
      </div>
      <FieldRequiredContext value={!optional}>{children}</FieldRequiredContext>
      <Lines hint={props.hint} warning={props.warning} />
      {problem && (
        <FieldError match className="text-sm text-destructive">
          <ProblemLine>{problem}</ProblemLine>
        </FieldError>
      )}
    </FieldPrimitive>
  );
}

export interface FieldSetProps
  extends
    FieldPlace,
    FieldLines,
    Omit<ComponentProps<typeof FieldSetPrimitive>, "children" | "className"> {
  legend: string;
  optional?: boolean;
  /** Several controls that answer one question, such as a `CheckboxGroup`. */
  children: ReactNode;
  className?: string;
}

/** A question answered by several controls, each named by its own caption. */
export function FieldSet({
  legend,
  optional = false,
  hint,
  warning,
  problem,
  size,
  startsRow,
  children,
  className,
  ...props
}: FieldSetProps) {
  return (
    <FieldSetPrimitive
      className={cn("flex min-w-0 flex-col gap-2", className)}
      {...placeAttributes({ size, startsRow })}
      {...props}
    >
      <FieldLegend
        className={cn(
          "mb-2 flex w-full items-baseline justify-between gap-2 text-sm leading-snug font-medium",
          problem && "text-destructive",
        )}
      >
        {legend}
        {optional && <Optional />}
      </FieldLegend>
      {children}
      <Lines hint={hint} warning={warning} />
      {problem && (
        <FieldDescription className="text-sm text-destructive">
          <ProblemLine>{problem}</ProblemLine>
        </FieldDescription>
      )}
    </FieldSetPrimitive>
  );
}

/**
 * A form's fields in rows by their size, as wide as the form is, not the window: one column below
 * 448px, then six, where a quarter or a third takes half the row, then twelve from 900px. A child
 * that is no field takes the whole row.
 */
export function FieldGrid({
  pairs = false,
  className,
  ...props
}: ComponentProps<"div"> & {
  /** Halves side by side from 576px, for a wide dialog, which never gets to 900px. */
  pairs?: boolean;
}) {
  return (
    <div className="@container w-full">
      <div
        className={cn(
          "grid grid-cols-1 items-start gap-4 @md:grid-cols-6 @md:[&>*]:col-span-6 @md:[&>[data-size=quarter]]:col-span-3 @md:[&>[data-size=third]]:col-span-3 @md:[&>[data-size][data-starts-row]]:col-start-1 @[56.25rem]:grid-cols-12 @[56.25rem]:[&>*]:col-span-12 @[56.25rem]:[&>[data-size=half]]:col-span-6 @[56.25rem]:[&>[data-size=quarter]]:col-span-3 @[56.25rem]:[&>[data-size=third]]:col-span-4",
          pairs && "@xl:[&>[data-size=half]]:col-span-3",
          className,
        )}
        {...props}
      />
    </div>
  );
}
