import { Button as ButtonPrimitive } from "@ui-sdk/react/button";
import {
  Dialog as DialogRoot,
  DialogBackdrop,
  DialogClose,
  DialogContent as DialogPart,
  DialogTrigger,
} from "@ui-sdk/react/dialog";
import {
  Slider,
  SliderControl,
  SliderIndicator,
  SliderThumb,
  SliderTrack,
} from "@ui-sdk/react/slider";
import { cn } from "cn";
import { FileTextIcon, PauseIcon, PlayIcon, XIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "#/components/ui/button.tsx";
import { bubbleTone } from "#/components/ui/chat-message.tsx";
import type { Side } from "#/components/ui/chat-message.tsx";
import { clockOf } from "#/components/ui/clock.ts";
import { backdropClassName } from "#/components/ui/overlay.ts";
import { toast } from "#/components/ui/toast.ts";

// What a message brings besides words, shown where it is.

/** A photo in the chat; a press shows it whole, over the page, and another closes it. */
export const ChatPhoto = ({ src, onFailed }: { src: string; onFailed?: () => void }) => (
  <DialogRoot>
    <DialogTrigger
      data-chat-part=""
      aria-label="Ampliar la foto"
      className="w-64 max-w-4/5 cursor-zoom-in overflow-hidden rounded-xl bg-muted outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <img
        src={src}
        alt="Foto"
        onError={onFailed}
        className="block max-h-80 min-h-24 w-full object-cover"
      />
    </DialogTrigger>
    <DialogBackdrop className={cn(backdropClassName, "bg-black/80")} />
    <DialogPart
      aria-label="Foto"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 transition-opacity duration-100 outline-none motion-reduce:transition-none data-ending-style:opacity-0 data-starting-style:opacity-0"
    >
      <DialogClose aria-label="Cerrar la foto" className="contents">
        <img
          src={src}
          alt="Foto"
          className="max-h-full max-w-full cursor-zoom-out rounded-lg object-contain"
        />
        <span className="absolute top-3 right-3 flex size-9 items-center justify-center rounded-full bg-black/60 text-white">
          <XIcon aria-hidden="true" className="size-5" />
        </span>
      </DialogClose>
    </DialogPart>
  </DialogRoot>
);

/** A file, opened in a tab of its own. */
export function ChatFile({ name, href }: { name: string; href: string }) {
  const extension = /\.(\w{1,5})$/.exec(name)?.[1]?.toUpperCase();
  return (
    <ButtonPrimitive
      data-chat-part=""
      aria-label={`Abrir ${name}`}
      render={<a href={href} target="_blank" rel="noreferrer" />}
      className="flex max-w-4/5 min-w-0 items-center gap-2.5 rounded-xl border px-2.5 py-2 text-sm transition-colors duration-150 outline-none hover:bg-muted focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none"
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted">
        <FileTextIcon aria-hidden="true" className="size-4" />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="truncate font-medium">{name}</span>
        <span className="text-xs text-muted-foreground">{extension ?? "Archivo"}</span>
      </span>
    </ButtonPrimitive>
  );
}

const sayFailed = () =>
  toast.destructive("No pudimos reproducir el mensaje de voz. Probá de nuevo.");

/** The one being heard: another that starts stops it. */
let playing: HTMLAudioElement | null = null;

/** A voice note, in its side's bubble; `seconds` is how long it is, when that is known. */
export function VoiceNote(props: {
  side: Side;
  isWaiting?: boolean;
  src: string;
  seconds: number | null;
  /** Asks for nothing until it is played, for a file that is not ours to keep. */
  isLazy?: boolean;
  /** In place of the toast that it could not be played. */
  onFailed?: () => void;
}) {
  const { onFailed = sayFailed } = props;
  const audio = useRef<HTMLAudioElement>(null);
  /** Whether this press already said it failed: the player says so twice. */
  const hasFailed = useRef(false);
  const [isPlaying, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const [read, setRead] = useState<number | null>(null);
  const known = read ?? props.seconds;
  const length = known ?? 0;

  useEffect(() => {
    const element = audio.current;
    return () => {
      // Out of the page it would go on, with nothing to stop it.
      if (element?.paused === false) {
        element.pause();
      }
      if (playing === element) {
        playing = null;
      }
    };
  }, []);

  function fail() {
    setPlaying(false);
    if (!hasFailed.current) {
      hasFailed.current = true;
      onFailed();
    }
  }

  function toggle() {
    const element = audio.current;
    if (!element) {
      return;
    }
    if (!element.paused) {
      element.pause();
      return;
    }
    if (playing !== element) {
      playing?.pause();
    }
    playing = element;
    hasFailed.current = false;
    if (props.isLazy && element.getAttribute("src") !== props.src) {
      // Given at the press: with one from the start, asking early is up to the browser.
      element.setAttribute("src", props.src);
    } else if (element.error) {
      // One that failed plays again only if it is asked for anew.
      element.load();
    }
    element.play().catch((error: unknown) => {
      // Another press, or another note, stopped it before it began.
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        fail();
      }
    });
  }

  return (
    <div
      data-chat-part=""
      role="group"
      aria-label="Mensaje de voz"
      className={cn(
        "flex w-64 max-w-4/5 items-center gap-2 rounded-xl border border-transparent py-1.25 pr-3 pl-1.5 text-sm",
        bubbleTone(props.side, props.isWaiting),
      )}
    >
      <audio
        ref={audio}
        src={props.isLazy ? undefined : props.src}
        preload={props.isLazy ? "none" : "metadata"}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setAt(0)}
        onError={() => {
          // One that was never asked for says so when it is.
          if (isPlaying) {
            fail();
          }
        }}
        onTimeUpdate={({ currentTarget }) =>
          setAt(currentTarget.ended ? 0 : currentTarget.currentTime)
        }
        onDurationChange={({ currentTarget: { duration } }) =>
          setRead(Number.isFinite(duration) ? duration : null)
        }
      />
      <Button
        variant="ghost"
        size="icon"
        aria-label={isPlaying ? "Pausar" : "Escuchar"}
        onClick={toggle}
        className="rounded-full hover:bg-current/15 hover:text-current dark:hover:bg-current/15"
      >
        {isPlaying ? (
          <PauseIcon aria-hidden="true" className="fill-current" />
        ) : (
          <PlayIcon aria-hidden="true" className="fill-current" />
        )}
      </Button>
      <Slider
        min={0}
        max={Math.max(length, 0.1)}
        step={0.1}
        largeStep={5}
        value={Math.min(at, length)}
        disabled={length === 0}
        format={(value) => clockOf(value)}
        onValueChange={(value) => {
          const next = Number(value);
          setAt(next);
          if (audio.current) {
            audio.current.currentTime = next;
          }
        }}
        className="min-w-0 flex-1"
      >
        <SliderControl className="flex h-8 cursor-pointer touch-none items-center">
          <SliderTrack className="relative h-1 w-full rounded-full bg-current/25">
            <SliderIndicator className="h-full rounded-full bg-current" />
            <SliderThumb
              aria-label="Posición"
              className="size-3 rounded-full bg-current has-focus-visible:ring-3 has-focus-visible:ring-ring"
            />
          </SliderTrack>
        </SliderControl>
      </Slider>
      {/* As wide as four digits, so the bar holds still. */}
      <span className="w-9 shrink-0 text-end text-xs">
        {at === 0 && known === null ? "--:--" : clockOf(at > 0 ? at : length)}
      </span>
    </div>
  );
}
