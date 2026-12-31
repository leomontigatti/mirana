import { CircleCheckIcon, CircleXIcon } from "lucide-react";

import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { useWhatsappOn } from "#/hooks/use-whatsapp-on.ts";

/**
 * After the phone the messages go to, the patient's or a guardian's: a check when they go out by
 * WhatsApp, an X when the patient turned WhatsApp off. `isInRow` where a row that opens holds it. None
 * while the deployment has WhatsApp off.
 */
export function RecipientMark(props: { on: boolean; isInRow?: boolean }) {
  const whatsappOn = useWhatsappOn();
  if (!whatsappOn) {
    return null;
  }
  const label = props.on ? "Recibe los mensajes por WhatsApp" : "No recibe mensajes por WhatsApp";
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            role="img"
            aria-label={label}
            tabIndex={props.isInRow ? undefined : 0}
            className="relative inline-flex"
          />
        }
      >
        {props.on ? (
          <CircleCheckIcon className="text-success size-4" aria-hidden="true" />
        ) : (
          <CircleXIcon className="text-destructive size-4" aria-hidden="true" />
        )}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
