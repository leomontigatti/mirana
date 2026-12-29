import { useCallback, useState } from "react";

import { useFormAction } from "#/components/admin-form.tsx";
import { ConfirmDialog } from "#/components/confirm-dialog.tsx";
import { Detail } from "#/components/record-section.tsx";
import { Alert, AlertDescription, AlertTitle } from "#/components/shadcn/alert.tsx";
import { Badge } from "#/components/shadcn/badge.tsx";
import { Button } from "#/components/shadcn/button.tsx";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
  FieldLegend,
  FieldSet,
  FieldTitle,
} from "#/components/shadcn/field.tsx";
import { RadioGroup, RadioGroupItem } from "#/components/shadcn/radio-group.tsx";
import { Spinner } from "#/components/shadcn/spinner.tsx";
import { practiceTimeZone } from "#/lib/dates.ts";
import { connectionModes, messagingLimitLabels } from "#/lib/whatsapp.ts";
import type { ConnectionMode, ConnectionState, NumberHoldReason } from "#/lib/whatsapp.ts";
import { connectWhatsapp, disconnectWhatsapp } from "#/server/whatsapp.functions.ts";
import type { getWhatsappSettings } from "#/server/whatsapp.functions.ts";
import { formatDateTime } from "#/lib/dates.ts";

import {
  comesBackText,
  leftText,
  returnsOnItsOwn,
} from "#/routes/_app/notificaciones/-notification-copy.ts";
import {
  loadFacebookSdk,
  runEmbeddedSignup,
} from "#/routes/_app/whatsapp/configuracion/-embedded-signup.ts";

// The organization's number in the WhatsApp settings: connected through Meta's
// Embedded Signup, with its state and messaging limit, or the button to connect it.

type Settings = Extract<Awaited<ReturnType<typeof getWhatsappSettings>>, { ok: true }>;
type Connection = NonNullable<Settings["connection"]>;
type Signup = NonNullable<Settings["signup"]>;

const stateLabels: Record<ConnectionState, string> = {
  connected: "Conectado",
  failed: "Con error",
  disconnected: "Desconectado",
};

/** How the number is used (ADR-0020): only through mirana, or shared with the WhatsApp Business app. */
const modes: Record<ConnectionMode, { label: string; description: string }> = {
  cloudApi: {
    label: "Un número nuevo",
    description:
      "Solo lo usa mirana. En Meta elegís o creás la cuenta de WhatsApp Business, agregás el número y la forma de pago, que Meta le cobra a la organización.",
  },
  coexistence: {
    label: "El número de la app de WhatsApp Business",
    description:
      "El consultorio lo sigue usando en el teléfono, y mirana escribe desde el mismo número. En Meta lo confirmás desde la app.",
  },
};

/** What changes in the WhatsApp Business app once mirana shares its number (ADR-0020 § Connecting and disconnecting). */
const appChanges = [
  "Los grupos no se sincronizan, y las listas de difusión quedan solo para leer.",
  "Se apagan los mensajes temporales, los de ver una vez y la ubicación en tiempo real.",
  "Los dispositivos vinculados se vinculan de nuevo, y WhatsApp para Windows deja de funcionar.",
  "Las listas automáticas y el agente de negocios de Meta tienen que estar apagados.",
  "El número envía hasta 20 mensajes por segundo.",
  "El teléfono principal tiene que abrir la app al menos cada 14 días: si no, Meta desconecta el número.",
  "Una respuesta escrita desde la app de WhatsApp toma la conversación, y el asistente deja de responderla.",
  "mirana no trae los chats ni los contactos anteriores.",
];

const stateVariants = {
  connected: "success",
  failed: "destructive",
  disconnected: "secondary",
} as const satisfies Record<ConnectionState, string>;

const refusalMessages = {
  unauthenticated: "Tu sesión terminó. Ingresá de nuevo.",
  forbidden: "Solo un administrador puede usar la configuración de WhatsApp.",
  mustChangePassword: "Elegí una contraseña nueva para continuar.",
  invalidInput: "Meta no devolvió los datos del número. Probá de nuevo.",
  // The setting the Worker misses is logged for whoever runs it (`src/organization/whatsapp.ts`).
  signupNotConfigured: "Todavía no se puede conectar un número desde mirana.",
  numberNotInAccount: "El número no pertenece a la cuenta de WhatsApp Business elegida.",
  numberTaken: "Ese número ya está conectado a otra organización.",
  accountTaken: "Esa cuenta de WhatsApp Business ya está conectada a otra organización.",
  alreadyChanging: "Otro administrador está cambiando el número. Esperá y recargá la página.",
  modeChanges: "Para conectar el número de otra forma, desconectá primero el que está conectado.",
  notConnected: "No hay un número conectado.",
  metaRefused: "Meta rechazó la conexión.",
  signupFailed: "No se pudo completar el registro en Meta.",
};

type Reason = keyof typeof refusalMessages;

/** Runs Embedded Signup and completes it on the server; Meta's own words, when it gave some, replace the refusal's copy. */
function useConnect(signup: Signup | null) {
  const action = useFormAction(refusalMessages);
  const appId = signup?.appId;

  /** The connect button's ref: the SDK loads once it shows, so the click opens the popup at once. A failure shows on the click. */
  const loadAhead = useCallback(
    (button: HTMLButtonElement | null) => {
      if (button && appId) {
        loadFacebookSdk(appId).catch(() => undefined);
      }
    },
    [appId],
  );

  async function signUp(found: Signup, mode: ConnectionMode) {
    const outcome = await runEmbeddedSignup(
      await loadFacebookSdk(found.appId),
      found.configurationId,
      mode,
    );
    if (outcome.kind !== "completed") {
      return outcome.kind === "cancelled"
        ? ({ ok: true } as const)
        : ({ ok: false, reason: "signupFailed", metaMessage: outcome.message } as const);
    }
    const result = await connectWhatsapp({ data: outcome.completion });
    return result.ok || result.reason !== "metaRefused"
      ? result
      : ({ ok: false, reason: "metaRefused", metaMessage: result.metaError.message } as const);
  }

  async function connect(mode: ConnectionMode) {
    if (!signup) {
      return;
    }
    let metaMessage: string | null = null;
    const done = await action.run(async () => {
      const result = await signUp(signup, mode);
      metaMessage = "metaMessage" in result ? result.metaMessage : null;
      return result.ok ? result : { ok: false, reason: result.reason as Reason };
    });
    if (!done && metaMessage) {
      action.setError(metaMessage);
    }
  }

  return { action, connect, loadAhead };
}

/**
 * The number's details, notices and the button that connects or disconnects
 * it, with no card: it shows inside the number's item of the assistant's status.
 */
export function NumberSection({ settings }: { settings: Settings }) {
  const { connection, signup } = settings;
  const connected = connection?.state === "connected";
  const { action, connect, loadAhead } = useConnect(signup);
  const [confirming, setConfirming] = useState(false);
  // Neither picked: the practice chooses how the number is used (ADR-0020),
  // again each time the choice shows after a number was connected.
  const [mode, setMode] = useState<ConnectionMode | null>(null);
  const [shownConnected, setShownConnected] = useState(connected);
  if (shownConnected !== connected) {
    setShownConnected(connected);
    setMode(null);
  }

  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
      <div className="flex flex-1 flex-col gap-4">
        <ConnectionNotices connection={connection} canSignUp={Boolean(signup) || connected} />
        {!connected && signup && (
          <ModeChoice mode={mode} onChange={setMode} disabled={action.pending} />
        )}
        <NumberState settings={settings} error={action.error} />
      </div>
      {connected ? (
        <Button variant="outline" disabled={action.pending} onClick={() => setConfirming(true)}>
          Desconectar
        </Button>
      ) : (
        <ConnectButton
          buttonRef={loadAhead}
          label={connection ? "Conectar de nuevo" : "Conectar número"}
          pending={action.pending}
          onConnect={signup && mode ? () => void connect(mode) : null}
        />
      )}
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="¿Desconectar el número?"
        description="mirana deja de enviar y recibir mensajes de WhatsApp hasta que conectes un número de nuevo."
        confirmLabel="Desconectar"
        onConfirm={() => void action.run(() => disconnectWhatsapp())}
      />
    </div>
  );
}

/** Meta's hold on the number, the change that failed, and the connection's details. */
function NumberState({ settings, error }: { settings: Settings; error: string | null }) {
  return (
    <>
      {settings.hold && <HoldNotice hold={settings.hold} />}
      {error && (
        <Alert variant="destructive">
          <AlertTitle>No se pudo cambiar el número</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {settings.connection && <ConnectionDetails connection={settings.connection} />}
    </>
  );
}

/** Opens Meta's signup; disabled while no signup or mode lets it, or while a change runs. */
function ConnectButton(props: {
  buttonRef: (button: HTMLButtonElement | null) => void;
  label: string;
  pending: boolean;
  onConnect: (() => void) | null;
}) {
  return (
    <Button
      ref={props.buttonRef}
      disabled={!props.onConnect || props.pending}
      onClick={() => props.onConnect?.()}
    >
      {props.pending && <Spinner data-icon="inline-start" aria-hidden />}
      {props.label}
    </Button>
  );
}

/**
 * How the number is to be used, picked before Meta's signup opens; sharing
 * the WhatsApp Business app's number lists what changes in the app first.
 */
function ModeChoice(props: {
  mode: ConnectionMode | null;
  onChange: (mode: ConnectionMode) => void;
  disabled: boolean;
}) {
  return (
    <FieldSet>
      <FieldLegend variant="label">Qué número conectás</FieldLegend>
      {props.mode === null && <FieldDescription>Elegí uno para conectarlo.</FieldDescription>}
      <RadioGroup
        value={props.mode}
        onValueChange={(value) => {
          const picked = connectionModes.find((one) => one === value);
          if (picked) {
            props.onChange(picked);
          }
        }}
        disabled={props.disabled}
      >
        {connectionModes.map((mode) => (
          <FieldLabel key={mode} htmlFor={`mode-${mode}`}>
            <Field orientation="horizontal">
              <FieldContent>
                <FieldTitle>{modes[mode].label}</FieldTitle>
                <FieldDescription>{modes[mode].description}</FieldDescription>
              </FieldContent>
              <RadioGroupItem value={mode} id={`mode-${mode}`} />
            </Field>
          </FieldLabel>
        ))}
      </RadioGroup>
      {props.mode === "coexistence" && (
        <Alert variant="warning">
          <AlertTitle>Qué cambia en la app de WhatsApp Business</AlertTitle>
          <AlertDescription>
            <ul className="list-disc pl-4">
              {appChanges.map((change) => (
                <li key={change}>{change}</li>
              ))}
            </ul>
            <p className="mt-2">
              Para cambiar de modo más adelante, desconectá el número y conectalo de nuevo.
            </p>
          </AlertDescription>
        </Alert>
      )}
    </FieldSet>
  );
}

/** Why a number cannot be connected, or stopped working. */
function ConnectionNotices(props: { connection: Connection | null; canSignUp: boolean }) {
  const { connection } = props;
  return (
    <>
      {!props.canSignUp && (
        <Alert variant="warning">
          <AlertTitle>No se puede conectar un número</AlertTitle>
          <AlertDescription>{refusalMessages.signupNotConfigured}</AlertDescription>
        </Alert>
      )}
      {connection?.state === "disconnected" && connection.failureReason !== null && (
        <Alert variant="warning">
          <AlertTitle>El número se desconectó de mirana</AlertTitle>
          <AlertDescription>
            {leftText(connection.failureReason)}{" "}
            {returnsOnItsOwn(connection.failureReason)
              ? `${comesBackText}.`
              : "Conectalo de nuevo para volver a enviar mensajes."}
          </AlertDescription>
        </Alert>
      )}
      {connection?.state === "failed" && (
        <Alert variant="destructive">
          <AlertTitle>Meta dejó de aceptar la conexión</AlertTitle>
          <AlertDescription>
            {connection.failureReason ?? "mirana no pudo usar la conexión guardada."} Conectá el
            número de nuevo para volver a enviar mensajes.
          </AlertDescription>
        </Alert>
      )}
    </>
  );
}

const holdTitles: Record<NumberHoldReason, string> = {
  restricted: "Meta restringió el número",
  disabled: "Meta deshabilitó la cuenta de WhatsApp",
  rateLimited: "Meta frenó los envíos del número",
};

/** Meta's hold on the number: the messages to patients wait until it ends. */
function HoldNotice({ hold }: { hold: NonNullable<Settings["hold"]> }) {
  const until =
    hold.until === null
      ? "hasta que Meta lo levante"
      : `hasta el ${formatDateTime(hold.until, practiceTimeZone)}`;
  return (
    <Alert variant="warning">
      <AlertTitle>{holdTitles[hold.reason]}</AlertTitle>
      <AlertDescription>
        Los mensajes a los pacientes esperan {until}, y salen después, salvo los que ya no
        correspondan.
      </AlertDescription>
    </Alert>
  );
}

function ConnectionDetails({ connection }: { connection: Connection }) {
  const limit = connection.messagingLimit;
  return (
    <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <Detail label="Número" value={connection.displayNumber} />
      <Detail label="Modo" value={modes[connection.mode].label} />
      <Detail
        label="Estado"
        value={
          <Badge variant={stateVariants[connection.state]}>{stateLabels[connection.state]}</Badge>
        }
      />
      <Detail
        label="Límite de mensajes de Meta"
        value={limit && (messagingLimitLabels.get(limit) ?? limit)}
      />
    </dl>
  );
}
