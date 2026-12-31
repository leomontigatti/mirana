import { Trash2Icon } from "lucide-react";

import { Button } from "#/components/ui/button.tsx";

/** `Quitar`, at the start of a small record's dialog's footer: it asks first, in the form's place. */
export const RemoveButton = (props: { disabled: boolean; onClick: () => void }) => (
  <Button variant="destructive" disabled={props.disabled} onClick={props.onClick}>
    <Trash2Icon aria-hidden="true" /> Quitar
  </Button>
);
