import type { ReactNode } from "react";

export interface Fact {
  label: string;
  /** `null` when it is not known. */
  value: ReactNode;
  /** What it says instead when no value is an answer of its own, such as `Ninguno`. */
  missing?: string;
  /** Takes the whole row, for a value too long for half a card. */
  wide?: boolean;
}

/**
 * What is known of a record: each value under its name, in two columns where they fit. The name is as
 * dark as a form's label, so that only what is missing is grey.
 */
export const Facts = ({ facts }: { facts: readonly Fact[] }) => (
  <div className="@container">
    <dl className="grid gap-x-4 gap-y-3 text-sm @2xs:grid-cols-2">
      {facts.map(({ label, value, missing = "Sin cargar", wide = false }) => (
        <div key={label} className={wide ? "col-span-full" : undefined}>
          <dt className="text-xs font-medium">{label}</dt>
          <dd className="wrap-anywhere">
            {value ?? <span className="text-muted-foreground">{missing}</span>}
          </dd>
        </div>
      ))}
    </dl>
  </div>
);
