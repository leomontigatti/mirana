import { useState } from "react";

import { Button } from "#/components/ui/button.tsx";
import { ConfirmDialog } from "#/components/ui/confirm-dialog.tsx";
import { useInboxAction } from "#/routes/_app/conversaciones/-messages.tsx";
import { withdrawLateReply } from "#/server/inbox.functions.ts";

const refusals = {
  unauthenticated: "Tu sesión terminó. Ingresá de nuevo.",
  forbidden: "Solo el personal puede retirar respuestas.",
  mustChangePassword: "Elegí una contraseña nueva para continuar.",
  invalidInput: "No encontramos esa respuesta.",
  notFound: "No encontramos esa respuesta, o no la escribiste vos.",
  notWaiting: "La respuesta ya no está en espera. Recargá la página.",
  answered: "El paciente ya respondió: la respuesta le llega ahora y no se puede retirar.",
};

/** Withdraws the member's own reply that waits for the patient, once they confirm: it never reaches them. */
export function WithdrawReply({ lateReplyId }: { lateReplyId: string }) {
  const { running, run } = useInboxAction(refusals);
  const [isAsking, setAsking] = useState(false);
  return (
    <>
      <Button variant="ghost" size="sm" disabled={running} onClick={() => setAsking(true)}>
        Retirar
      </Button>
      <ConfirmDialog
        open={isAsking}
        onOpenChange={setAsking}
        title="¿Retirar la respuesta en espera?"
        description="No le llega al paciente aunque responda la plantilla. Si no queda otra respuesta en espera y la plantilla todavía no salió, tampoco se la enviamos."
        confirmLabel="Retirar respuesta"
        onConfirm={() =>
          run("withdraw-late-reply", () => withdrawLateReply({ data: { lateReplyId } }))
        }
      />
    </>
  );
}
