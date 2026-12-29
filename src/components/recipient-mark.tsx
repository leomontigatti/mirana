import { CircleCheckIcon, CircleXIcon } from "lucide-react";

import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/shadcn/tooltip.tsx";
import { useWhatsappOn } from "#/hooks/use-whatsapp-on.ts";

/**
 * After the phone the messages go to, the patient's or a guardian's: a check
 * when they go out by WhatsApp, an X when the patient turned WhatsApp off.
 * `inButton` where a button holds it, which takes the focus itself. None while
 * the deployment has WhatsApp off.
 */
export function RecipientMark(props: { on: boolean; inButton?: boolean }) {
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
            tabIndex={props.inButton ? undefined : 0}
            className="inline-flex"
          />
        }
      >
        {props.on ? (
          <CircleCheckIcon className="text-success size-4" aria-hidden />
        ) : (
          <CircleXIcon className="text-destructive size-4" aria-hidden />
        )}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
