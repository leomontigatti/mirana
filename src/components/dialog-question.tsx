import { useId, useRef, useState } from "react";
import type { ReactNode } from "react";
import { flushSync } from "react-dom";

import { Button } from "#/components/ui/button.tsx";
import { DialogFooter } from "#/components/ui/dialog.tsx";

// A question a form asks from its dialog, in the form's place and never in a second dialog over it.

interface Question {
  title: string;
  description: string;
  /** The action's own name. */
  confirmLabel: string;
  /** Awaited with a spinner. */
  onConfirm: () => Promise<void>;
  /** A second answer to the same question; with one, no answer is red. */
  alternative?: { label: string; onSelect: () => Promise<void> };
}

/** `drop` goes back to the form, as it was left, and to what had the focus in it. */
export function useDialogQuestion() {
  const [question, setQuestion] = useState<Question | null>(null);
  const focused = useRef<Element | null>(null);
  return {
    question,
    ask: (next: Question) => {
      // Read before the form hides, which takes the focus from it. Asked again, it stays the form's.
      focused.current ??= document.activeElement;
      setQuestion(next);
    },
    drop: () => {
      flushSync(() => setQuestion(null));
      if (focused.current instanceof HTMLElement) {
        focused.current.focus();
      }
      focused.current = null;
    },
  };
}

export function DialogQuestion(props: {
  question: Question | null;
  onCancel: () => void;
  /** The form, with its header. */
  children: ReactNode;
}) {
  const { question } = props;
  return (
    <>
      {/* Hidden, not taken away: it keeps what was written. */}
      <div className={question ? "hidden" : "contents"}>{props.children}</div>
      {question && <Asked {...question} onCancel={props.onCancel} />}
    </>
  );
}

function Asked(props: Question & { onCancel: () => void }) {
  const { alternative } = props;
  const id = useId();
  const [running, setRunning] = useState<"alternative" | "confirm" | null>(null);
  async function answer(which: "alternative" | "confirm", act: () => Promise<void>) {
    setRunning(which);
    await act();
    setRunning(null);
  }
  return (
    <div
      role="group"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-description`}
      className="flex flex-col gap-4"
    >
      <div className="flex flex-col gap-2 pr-8">
        <h2 id={`${id}-title`} className="text-base leading-snug font-medium">
          {props.title}
        </h2>
        <p id={`${id}-description`} className="text-muted-foreground">
          {props.description}
        </p>
      </div>
      <DialogFooter>
        <Button
          autoFocus
          variant={alternative ? "ghost" : "outline"}
          disabled={running !== null}
          onClick={props.onCancel}
        >
          Cancelar
        </Button>
        {alternative && (
          <Button
            variant="outline"
            pending={running === "alternative"}
            disabled={running !== null}
            onClick={() => void answer("alternative", alternative.onSelect)}
          >
            {alternative.label}
          </Button>
        )}
        <Button
          variant={alternative ? "default" : "destructive"}
          pending={running === "confirm"}
          disabled={running !== null}
          onClick={() => void answer("confirm", props.onConfirm)}
        >
          {props.confirmLabel}
        </Button>
      </DialogFooter>
    </div>
  );
}
