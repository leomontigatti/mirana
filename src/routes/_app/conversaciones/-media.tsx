import { ImageIcon, VideoIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "#/components/ui/button.tsx";
import { ChatFile, ChatPhoto, VoiceNote } from "#/components/ui/chat-media.tsx";
import { toast } from "#/components/ui/toast.ts";
import type { MessageMedia } from "#/lib/message-media.ts";
import type { InboxMessage } from "#/organization/inbox.ts";
import { mediaAction } from "#/routes/_app/conversaciones/-labels.ts";

// A patient's voice note, photo, video or file, in the chat where they sent it, asked of Meta at
// each press through the media route (`src/server/message-media.ts`): nothing is fetched before
// the press, and nothing is kept after it.

/**
 * What opens the media of `message`, read at `now`; the line that says it is gone once Meta deleted
 * it, also when that happened while the page was open. A press Meta did not serve is a toast, and
 * the button stays for a retry.
 */
export function MessageMediaControl(props: {
  conversationId: string;
  message: InboxMessage & { media: MessageMedia };
  now: number;
}) {
  const { conversationId, message } = props;
  const [isGone, setGone] = useState(false);
  const [isOpen, setOpen] = useState(false);
  const action = isGone ? null : mediaAction(message.media, props.now);
  if (action === null) {
    return (
      <p className="px-3 text-xs text-muted-foreground">
        Ya no está disponible en WhatsApp (pasaron más de 7 días)
      </p>
    );
  }
  function fail() {
    setOpen(false);
    if (Date.now() >= message.media.availableUntil) {
      setGone(true);
    } else {
      toast.destructive("WhatsApp no entregó el archivo.", {
        description: "Probá de nuevo en un rato.",
      });
    }
  }
  const url = `/api/conversaciones/${conversationId}/mensajes/${message.id}`;
  switch (message.media.kind) {
    case "audio":
      return <VoiceNote side="theirs" src={url} seconds={null} isLazy onFailed={fail} />;
    case "document":
      return <ChatFile href={url} name={message.media.filename ?? "Archivo"} />;
    case "image":
    case "video": {
      const isPhoto = message.media.kind === "image";
      if (!isOpen) {
        return (
          <Button variant="outline" data-chat-part="" onClick={() => setOpen(true)}>
            {isPhoto ? <ImageIcon aria-hidden="true" /> : <VideoIcon aria-hidden="true" />}
            {action}
          </Button>
        );
      }
      return isPhoto ? (
        <ChatPhoto src={url} onFailed={fail} />
      ) : (
        <video
          controls
          autoPlay
          data-chat-part=""
          aria-label="Video"
          src={url}
          onError={fail}
          className="max-h-80 min-h-24 w-64 max-w-4/5 rounded-xl bg-muted"
        />
      );
    }
  }
}
