import { useState } from "react";

import { Alert, AlertAction, AlertDescription, AlertTitle } from "#/components/shadcn/alert.tsx";
import { Button } from "#/components/shadcn/button.tsx";
import { Spinner } from "#/components/shadcn/spinner.tsx";
import { formatDateTime } from "#/lib/dates.ts";
import { practiceTimeZone } from "#/lib/dates.ts";
import { useRefresh } from "#/hooks/use-refresh.ts";
import type { ConversationSummary } from "#/organization/inbox.ts";
import type { ShownOptOut } from "#/organization/opt-out-holds.ts";
import { submitOptOutDecision } from "#/server/patients.functions.ts";

import { namedByHeader } from "#/routes/_app/conversaciones/-labels.ts";
import { useInboxAction } from "#/routes/_app/conversaciones/-messages.tsx";

// An opt-out decided where it was said (docs/domain/patients.md § WhatsApp
// consent): under the patient's reply that looked like one, a `warning` alert
// as wide as the chat for each patient it held, named unless the header names
// that patient alone, with turning their WhatsApp consent off or keeping it, for
// whoever reads the conversation, since every reader may change consent. Once
// decided, here or on the patient's record, the alert is a muted line saying
// who decided what, and when.

const refusals = {
  unauthenticated: "Tu sesión terminó. Ingresá de nuevo.",
  forbidden: "No podés cambiar el WhatsApp de los pacientes.",
  mustChangePassword: "Elegí una contraseña nueva para continuar.",
  invalidInput: "No encontramos ese pedido de baja. Recargá la página.",
  notFound: "No encontramos al paciente. Recargá la página.",
  decided: "Otra persona ya lo decidió.",
};

/** The opt-out's rows under the patient's message: the held patients' to decide, then the decided lines. */
export function OptOutRows({
  optOuts,
  patients,
}: {
  optOuts: ShownOptOut[];
  /** The patients the conversation's header names. */
  patients: ConversationSummary["patients"];
}) {
  const refresh = useRefresh();
  const action = useInboxAction(refusals);
  // The button saving, which shows the spinner while every button waits.
  const [saving, setSaving] = useState<string | null>(null);
  const pending = optOuts.filter((one) => one.decision === null);

  async function decide(one: ShownOptOut, whatsappConsent: boolean) {
    const data = { messageId: one.messageId, patientId: one.patient.id, whatsappConsent };
    setSaving(`${one.patient.id}-${whatsappConsent}`);
    try {
      // A decision someone else made shows once the page reloads.
      if (!(await action.run("decide-opt-out", () => submitOptOutDecision({ data })))) {
        await refresh();
      }
    } finally {
      setSaving(null);
    }
  }

  const button = (one: ShownOptOut, keep: boolean, label: string) => (
    <DecisionButton
      saving={saving === `${one.patient.id}-${keep}`}
      // Until the page has reloaded after a refusal too.
      disabled={saving !== null}
      onClick={() => void decide(one, keep)}
    >
      {label}
    </DecisionButton>
  );

  return (
    <>
      {pending.map((one) => (
        <Alert key={one.patient.id} variant="warning" className="w-full">
          <AlertTitle>
            {namedByHeader({ patients }, one.patient.id)
              ? "Parece un pedido de baja"
              : `Parece un pedido de baja de ${one.patient.name}`}
          </AlertTitle>
          <AlertDescription>Sus recordatorios y avisos esperan hasta que decidas.</AlertDescription>
          <AlertAction>
            {button(one, false, "Dejar de enviar")}
            {button(one, true, "Seguir enviando")}
          </AlertAction>
        </Alert>
      ))}
      {optOuts.map(
        (one) =>
          one.decision && (
            <p key={one.patient.id} className="text-muted-foreground text-xs">
              {`${one.decision.by} decidió ${one.decision.kept ? "seguir enviando" : "dejar de enviar"}${namedByHeader({ patients }, one.patient.id) ? "" : ` a ${one.patient.name}`} · ${formatDateTime(one.decision.at, practiceTimeZone)}`}
            </p>
          ),
      )}
    </>
  );
}

/** One of the two decisions, with the spinner while it saves. */
function DecisionButton(props: {
  saving: boolean;
  disabled: boolean;
  onClick: () => void;
  children: string;
}) {
  return (
    <Button variant="link" size="sm" disabled={props.disabled} onClick={props.onClick}>
      {props.saving && <Spinner data-icon="inline-start" aria-hidden />}
      {props.children}
    </Button>
  );
}
