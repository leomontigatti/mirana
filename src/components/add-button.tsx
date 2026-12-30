import { PlusIcon } from "lucide-react";

import { Button } from "#/components/ui/button.tsx";
import { IconTooltip } from "#/components/ui/icon-tooltip.tsx";

/** A `RecordCard`'s action that adds to the list it holds. */
export const AddButton = (props: { label: string; onClick: () => void }) => (
  <IconTooltip
    label={props.label}
    render={
      <Button variant="ghost" size="icon-sm" aria-label={props.label} onClick={props.onClick} />
    }
  >
    <PlusIcon aria-hidden="true" />
  </IconTooltip>
);
