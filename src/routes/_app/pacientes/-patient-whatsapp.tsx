import { Alert, AlertAction, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { formatDateTime, practiceTimeZone } from "#/lib/dates.ts";
import type { Patient } from "#/organization/patients.ts";

/**
 * A patient's WhatsApp when it is not the regular state: off, an `info` like an archived record's; or
 * held by a reply that looks like an opt-out, a `warning` until someone decides.
 */
export function WhatsappAlert(props: {
  patient: Patient;
  optOutPendingSince: number | null;
  isChanging: boolean;
  onChange: (whatsappConsent: boolean) => void;
}) {
  const { optOutPendingSince, isChanging, onChange } = props;
  if (!props.patient.whatsappConsent) {
    return (
      <Alert variant="info" role="status">
        <AlertTitle>No recibe mensajes por WhatsApp</AlertTitle>
        <AlertDescription>No se le envían recordatorios ni avisos de sus turnos.</AlertDescription>
        <AlertAction>
          <Button variant="link" disabled={isChanging} onClick={() => onChange(true)}>
            Volver a enviar
          </Button>
        </AlertAction>
      </Alert>
    );
  }
  if (optOutPendingSince === null) {
    return null;
  }
  return (
    <Alert variant="warning" role="status">
      <AlertTitle>Pidió no recibir más mensajes</AlertTitle>
      <AlertDescription>
        {`El ${formatDateTime(optOutPendingSince, practiceTimeZone)} su número respondió algo que parece un pedido de baja. Sus recordatorios y avisos quedan en espera hasta que decidas.`}
      </AlertDescription>
      <AlertAction>
        <Button variant="link" disabled={isChanging} onClick={() => onChange(false)}>
          Dejar de enviar
        </Button>
        <Button variant="link" disabled={isChanging} onClick={() => onChange(true)}>
          Seguir enviando
        </Button>
      </AlertAction>
    </Alert>
  );
}
