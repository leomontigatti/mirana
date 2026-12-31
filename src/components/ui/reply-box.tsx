import {
  FileInput,
  FileInputDropzone,
  FileInputItem,
  FileInputItemRemove,
  FileInputList,
  FileInputTrigger,
} from "@ui-sdk/react/file-input";
import {
  ArrowUpIcon,
  FileTextIcon,
  ImageIcon,
  MicIcon,
  PaperclipIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { useCallback, useEffect, useId, useRef, useSyncExternalStore } from "react";
import type { ComponentProps, ReactNode } from "react";

import { Button } from "#/components/ui/button.tsx";
import type { ButtonProps } from "#/components/ui/button.tsx";
import { clockOf } from "#/components/ui/clock.ts";
import { IconTooltip } from "#/components/ui/icon-tooltip.tsx";
import { InputGroup, InputGroupTextarea } from "#/components/ui/input-group.tsx";

// Where a member answers a conversation: one row that grows, its buttons round and in it. The
// microphone's place is the send button's once there is something to send.

const groupClassName = "flex-wrap items-end gap-1 rounded-[1.25rem] p-1 has-[>textarea]:p-1";

/** A finger is what types: its Enter is for another line, as in WhatsApp. */
const touch = "(pointer: coarse)";
const useIsTouch = () =>
  useSyncExternalStore(
    (onChange) => {
      const query = matchMedia(touch);
      query.addEventListener("change", onChange);
      return () => query.removeEventListener("change", onChange);
    },
    () => matchMedia(touch).matches,
    () => false,
  );

function RoundButton(props: ButtonProps & { "aria-label": string; children: ReactNode }) {
  const { children, ...button } = props;
  return (
    <IconTooltip
      label={button["aria-label"]}
      render={<Button size="icon" focusableWhenDisabled {...button} className="rounded-full" />}
    >
      {children}
    </IconTooltip>
  );
}

type FileInputProps = ComponentProps<typeof FileInput>;

export interface ReplyBoxProps {
  text: string;
  onTextChange: (text: string) => void;
  /** An answer already written, offered while the box is empty: Tab or its button puts it in. */
  suggestion?: string | null;
  maxLength?: number;
  onSend: () => void;
  isSending: boolean;
  /** What sending does, for an agent that must ask first, such as `Le manda la respuesta al cliente`. */
  sendConfirm: string;
  /** Left out where no file can go. */
  file?: {
    /** What the button says, such as `Adjuntar una foto o un PDF`. */
    label: string;
    chosen: File | null;
    onChange: (file: File | null) => void;
    accept: FileInputProps["accept"];
    maxSize: number;
    onReject: FileInputProps["onReject"];
  };
  /** Left out where no voice note can go. */
  voice?: VoiceReply & { onRecord: () => void };
}

interface VoiceReply {
  /** How long the recording is; null once it is recorded, or while there is none. */
  seconds: number | null;
  /** There is a recording, being made or waiting to go. */
  isOpen: boolean;
  /** The microphone went away: what was recorded can still go. */
  isCutShort: boolean;
  isBusy: boolean;
  sendConfirm: string;
  onDiscard: () => void;
  onSend: () => void;
}

export function ReplyBox(props: ReplyBoxProps) {
  const { file, voice } = props;
  const field = useRef<HTMLTextAreaElement>(null);
  const attach = useRef<HTMLButtonElement>(null);
  const isTouch = useIsTouch();
  /** For when the button that was pressed leaves. By touch, not to the text: that opens the keyboard. */
  const keepFocus = useCallback(
    () => (isTouch ? attach.current : field.current)?.focus(),
    [isTouch],
  );
  const suggestionId = useId();
  const isRecording = voice?.isOpen ?? false;
  const wasRecording = useRef(isRecording);
  useEffect(() => {
    if (wasRecording.current && !isRecording) {
      keepFocus();
    }
    wasRecording.current = isRecording;
  }, [isRecording, keepFocus]);

  if (voice?.isOpen) {
    return <VoiceBox {...voice} />;
  }
  const hasContent = props.text.trim() !== "" || Boolean(file?.chosen);
  const canSend = hasContent && !props.isSending;
  const send = () => {
    if (canSend) {
      props.onSend();
      // Its button gives way to the microphone once the reply went. Who was writing goes on.
      if (props.text.trim() === "") {
        keepFocus();
      } else {
        field.current?.focus();
      }
    }
  };
  const suggestion = hasContent || props.text !== "" ? null : (props.suggestion ?? null);
  const accept = (written: string) => {
    props.onTextChange(written);
    field.current?.focus();
  };
  const box = (
    <InputGroup className={groupClassName}>
      {suggestion !== null && (
        <div className="flex w-full items-end gap-2 pt-1.5 pr-1 pl-2 text-sm">
          <p
            id={suggestionId}
            className="max-h-40 min-w-0 flex-1 overflow-y-auto wrap-anywhere whitespace-pre-wrap text-muted-foreground"
          >
            <span className="sr-only">Respuesta sugerida: </span>
            {suggestion}
          </p>
          <Button
            variant="outline"
            size="xs"
            aria-label="Usar la respuesta sugerida"
            onClick={() => accept(suggestion)}
          >
            Usar
            {!isTouch && (
              <kbd className="font-sans text-muted-foreground" aria-hidden="true">
                Tab
              </kbd>
            )}
          </Button>
        </div>
      )}
      {file?.chosen && (
        <FileInputList aria-label="Archivo para enviar" className="w-full px-1 pt-1">
          <FileInputItem>{({ file: chosen }) => <ChosenFile file={chosen} />}</FileInputItem>
        </FileInputList>
      )}
      {file && (
        <IconTooltip
          label={file.label}
          render={
            <FileInputTrigger
              ref={attach}
              aria-label={file.label}
              render={<Button variant="ghost" size="icon" className="rounded-full" />}
            />
          }
        >
          <PaperclipIcon aria-hidden="true" />
        </IconTooltip>
      )}
      <InputGroupTextarea
        ref={field}
        aria-label="Respuesta"
        placeholder="Escribí una respuesta"
        rows={1}
        autoResize
        submitShortcut={isTouch ? undefined : "enter"}
        onSubmit={send}
        value={props.text}
        maxLength={props.maxLength}
        onValueChange={props.onTextChange}
        aria-describedby={suggestion === null ? undefined : suggestionId}
        onKeyDown={(event) => {
          if (suggestion !== null && event.key === "Tab" && !event.shiftKey) {
            event.preventDefault();
            accept(suggestion);
          }
        }}
        className="min-w-0 px-2 py-1.5"
      />
      {voice && !hasContent && !props.isSending ? (
        <RoundButton variant="ghost" aria-label="Grabar un mensaje de voz" onClick={voice.onRecord}>
          <MicIcon aria-hidden="true" />
        </RoundButton>
      ) : (
        <RoundButton
          aria-label="Enviar"
          data-agent-confirm={props.sendConfirm}
          disabled={!hasContent}
          pending={props.isSending}
          onClick={send}
        >
          <ArrowUpIcon aria-hidden="true" />
        </RoundButton>
      )}
    </InputGroup>
  );
  return file ? (
    <FileInput
      accept={file.accept}
      maxSize={file.maxSize}
      value={file.chosen ? [file.chosen] : []}
      onValueChange={([chosen = null]) => {
        file.onChange(chosen);
        if (chosen === null) {
          keepFocus();
        }
      }}
      onReject={file.onReject}
    >
      <FileInputDropzone pasteTarget={() => field.current}>{box}</FileInputDropzone>
    </FileInput>
  ) : (
    box
  );
}

/** The file about to go, with the way to take it out. */
const ChosenFile = ({ file }: { file: File }) => (
  <span className="flex w-fit max-w-full items-center gap-1.5 rounded-lg border py-1 pr-1 pl-2 text-xs">
    {file.type.startsWith("image/") ? (
      <ImageIcon aria-hidden="true" className="size-4 shrink-0" />
    ) : (
      <FileTextIcon aria-hidden="true" className="size-4 shrink-0" />
    )}
    <span className="truncate font-medium">{file.name}</span>
    <FileInputItemRemove
      aria-label="Quitar el archivo"
      render={<Button variant="ghost" size="icon-xs" />}
    >
      <XIcon aria-hidden="true" />
    </FileInputItemRemove>
  </span>
);

/** In the box's place while a voice note is recorded, and until it goes. */
function VoiceBox(props: VoiceReply) {
  const send = useRef<HTMLDivElement>(null);
  // The microphone's button, where the focus was, is gone.
  useEffect(() => send.current?.querySelector("button")?.focus(), []);
  return (
    <InputGroup className="h-auto gap-1 rounded-[1.25rem] p-1">
      <RoundButton
        variant="ghost"
        aria-label="Descartar el mensaje de voz"
        disabled={props.isBusy}
        onClick={props.onDiscard}
      >
        <Trash2Icon aria-hidden="true" />
      </RoundButton>
      <p className="flex min-w-0 flex-1 items-center gap-2 px-1 text-sm">
        {props.seconds !== null && !props.isCutShort && (
          <span
            aria-hidden="true"
            className="size-2 shrink-0 animate-pulse rounded-full bg-destructive motion-reduce:animate-none"
          />
        )}
        <span role="status">{voiceText(props)}</span>
        {/* Out of the status, which would be read every second. */}
        {props.seconds !== null && <span>{clockOf(props.seconds)}</span>}
      </p>
      <div ref={send} className="flex">
        <RoundButton
          aria-label="Enviar el mensaje de voz"
          data-agent-confirm={props.sendConfirm}
          pending={props.isBusy}
          onClick={props.onSend}
        >
          <ArrowUpIcon aria-hidden="true" />
        </RoundButton>
      </div>
    </InputGroup>
  );
}

function voiceText({ seconds, isCutShort }: VoiceReply) {
  if (seconds === null) {
    return "Mensaje de voz";
  }
  return isCutShort ? "El micrófono se desconectó a los" : "Grabando";
}
