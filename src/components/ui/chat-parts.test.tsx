// @vitest-environment jsdom
import "#/test-support/jsdom.ts";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, expect, onTestFinished, test, vi } from "vite-plus/test";

import { VoiceNote } from "#/components/ui/chat-media.tsx";
import { Bubble, MessageStatus } from "#/components/ui/chat-message.tsx";
import { Chat, ChatItem, ChatMessage } from "#/components/ui/chat.tsx";
import { ConversationRow } from "#/components/ui/conversation-row.tsx";
import { ReplyBox } from "#/components/ui/reply-box.tsx";
import type { ReplyBoxProps } from "#/components/ui/reply-box.tsx";
import { ViewButtons } from "#/components/ui/view-buttons.tsx";

let isTouch = false;
beforeEach(() => {
  isTouch = false;
  vi.stubGlobal("matchMedia", () => ({
    matches: isTouch,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
});

const button = (name: string) => screen.getByRole("button", { name });

test("a view stays on when pressed again, and says how many it holds only when there are any", () => {
  const onChange = vi.fn();
  render(
    <ViewButtons
      label="Vistas"
      value="all"
      views={[
        { value: "all", label: "Todas" },
        { value: "unread", label: "Sin leer", count: 2, isUrgent: true },
        { value: "hidden", label: "Ocultas", count: 0 },
      ]}
      onChange={onChange}
    />,
  );
  expect(button("Todas").getAttribute("aria-pressed")).toBe("true");
  expect(button("Ocultas").textContent).toBe("Ocultas");
  fireEvent.click(button("Todas"));
  expect(onChange).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: /^Sin leer\s?2$/ }));
  expect(onChange).toHaveBeenCalledWith("unread");
});

test("a conversation is one link, which says who, what and how many unread", () => {
  render(
    <ConversationRow
      link={<a href="/uno" />}
      name="Nora Ejemplo"
      title="Nora Ejemplo"
      preview="¿Puede ser el jueves?"
      time="10:42"
      unread={2}
      status={<MessageStatus state="read" label="Leído" isShort />}
    />,
  );
  const name = screen.getByRole("link").textContent;
  expect(name).toContain("Nora Ejemplo");
  expect(name).toContain("¿Puede ser el jueves?");
  expect(name).toContain("2 sin leer");
  expect(screen.getByRole("img", { name: "Leído" })).toBeTruthy();
});

test("a status is an icon with a name, written out when the message may not have gone", () => {
  render(
    <>
      <MessageStatus state="read" label="Leído" />
      <MessageStatus state="failed" label="No enviado" />
      <MessageStatus state="unconfirmed" label="Sin confirmar" hint="Fijate en el teléfono" />
    </>,
  );
  expect(screen.getByRole("img", { name: "Leído" }).textContent).toBe("");
  expect(screen.getByText("No enviado")).toBeTruthy();
  expect(screen.getByText("Sin confirmar")).toBeTruthy();
});

/** Gives the chat a height, which jsdom has not: `top` is where its reader is. */
function layOut(viewport: HTMLElement, scrollHeight: number) {
  Object.defineProperty(viewport, "clientHeight", { configurable: true, value: 100 });
  Object.defineProperty(viewport, "scrollHeight", { configurable: true, value: scrollHeight });
}

const theirs = (...ids: number[]) => ids.map((id) => ({ id, fromMe: false }));
const ours = (...ids: number[]) => ids.map((id) => ({ id, fromMe: true }));
const chat = (messages: { id: number; fromMe: boolean }[], before?: string) => (
  <Chat messages={messages} before={before} footer={() => null}>
    {messages.map(({ id }) => (
      <ChatItem key={id}>
        <ChatMessage id={id} side="theirs">
          <Bubble side="theirs">{`mensaje ${id}`}</Bubble>
        </ChatMessage>
      </ChatItem>
    ))}
  </Chat>
);
const region = () => screen.getByRole("region", { name: "Mensajes" });
const said = () => screen.getByRole("status").textContent;
function scrollTo(top: number) {
  region().scrollTop = top;
  fireEvent.scroll(region());
}

test("the chat follows the newest message until its reader goes up, then counts what arrives", () => {
  const { rerender } = render(chat(theirs(1)));
  layOut(region(), 400);
  expect(said()).toBe("");
  rerender(chat(theirs(1, 2)));
  expect(region().scrollTop).toBe(400);
  expect(said()).toBe("Mensaje nuevo");
  expect(screen.queryByRole("button")).toBeNull();

  scrollTo(50);
  expect(button("Ir al último mensaje").textContent).toBe("");
  layOut(region(), 500);
  rerender(chat([...theirs(1, 2, 3), ...ours(4), ...theirs(5)]));
  expect(region().scrollTop).toBe(50);
  expect(button("Ir al último mensaje").textContent).toBe("2");
  expect(said()).toBe("2 mensajes nuevos");

  scrollTo(400);
  expect(screen.queryByRole("button")).toBeNull();
  expect(said()).toBe("");
});

test("earlier messages that load above are neither counted nor announced as new", () => {
  const { rerender } = render(chat(ours(5), "Anteriores"));
  layOut(region(), 400);
  rerender(chat(ours(5), "Anteriores"));
  scrollTo(50);
  rerender(chat([...theirs(1, 2), ...ours(5)]));
  expect(said()).toBe("");
  expect(button("Ir al último mensaje").textContent).toBe("");
});

test("a message that arrives before a reply still waiting to go is new all the same", () => {
  const { rerender } = render(chat([...theirs(1), ...ours(9)]));
  layOut(region(), 400);
  rerender(chat([...theirs(1, 2), ...ours(9)]));
  expect(said()).toBe("Mensaje nuevo");
  scrollTo(50);
  rerender(chat([...theirs(1, 2, 3), ...ours(9)]));
  expect(said()).toBe("1 mensaje nuevo");
});

test("the contact's first message is new even above a reply still waiting to go", () => {
  const { rerender } = render(chat(ours(9)));
  layOut(region(), 400);
  rerender(chat([...theirs(1), ...ours(9)]));
  expect(said()).toBe("Mensaje nuevo");
});

/** Puts each message at its height in the chat, whose viewport is 100px high. */
function placeAt(places: Map<string, number>) {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const isMessage = this.matches("[data-chat-part], [data-chat-message]");
    const scrolled = this.closest("[role=region]")?.scrollTop ?? 0;
    const top = isMessage ? (places.get(this.textContent) ?? 0) - scrolled : 0;
    return new DOMRect(0, top, 100, isMessage ? 40 : 100);
  });
  onTestFinished(() => void vi.restoreAllMocks());
}

test("what is read stays put when something above it changes size", () => {
  const { rerender } = render(chat(theirs(1, 2, 3)));
  layOut(region(), 400);
  const places = new Map([
    ["mensaje 1", 20],
    ["mensaje 2", 70],
    ["mensaje 3", 300],
  ]);
  placeAt(places);
  rerender(chat(theirs(1, 2, 3)));
  scrollTo(50);
  places.set("mensaje 2", 270).set("mensaje 3", 500);
  layOut(region(), 600);
  rerender(chat(theirs(1, 2, 3)));
  expect(region().scrollTop).toBe(250);
});

test("a photo that grows past the end of the view moves nothing", () => {
  const { rerender } = render(chat(theirs(1, 2)));
  layOut(region(), 600);
  const places = new Map([
    ["mensaje 1", 20],
    ["mensaje 2", 300],
  ]);
  placeAt(places);
  rerender(chat(theirs(1, 2)));
  scrollTo(50);
  places.set("mensaje 2", 500);
  rerender(chat(theirs(1, 2)));
  expect(region().scrollTop).toBe(50);
});

test("what is read stays put when its run is split, which makes it anew", () => {
  const split = (key: string) => (
    <Chat messages={theirs(1, 2)} footer={() => null}>
      <ChatItem key={key}>
        <ChatMessage id={1} side="ours">
          <Bubble side="ours">mensaje 1</Bubble>
        </ChatMessage>
      </ChatItem>
    </Chat>
  );
  const { rerender } = render(split("a"));
  layOut(region(), 600);
  const places = new Map([["mensaje 1", 70]]);
  placeAt(places);
  rerender(split("a"));
  scrollTo(50);
  places.set("mensaje 1", 90);
  rerender(split("b"));
  expect(region().scrollTop).toBe(70);
});

test("a chat opened at a message has it in the middle, and stays there as others arrive", () => {
  placeAt(
    new Map([
      ["mensaje 1", 20],
      ["mensaje 2", 200],
      ["mensaje 3", 500],
    ]),
  );
  const height = vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(100);
  const all = vi.spyOn(Element.prototype, "scrollHeight", "get").mockReturnValue(600);
  const opened = (messages: { id: number; fromMe: boolean }[], openAt: number) => (
    <Chat messages={messages} openAt={openAt} footer={() => null}>
      {messages.map(({ id }) => (
        <ChatMessage key={id} id={id} side="theirs">
          <Bubble side="theirs">{`mensaje ${id}`}</Bubble>
        </ChatMessage>
      ))}
    </Chat>
  );
  const { rerender, unmount } = render(opened(theirs(1, 2, 3), 2));
  expect(region().scrollTop).toBe(170);
  rerender(opened(theirs(1, 2, 3, 4), 2));
  expect(region().scrollTop).toBe(170);
  expect(said()).toBe("1 mensaje nuevo");
  unmount();

  // One that is not there leaves it at the newest.
  render(opened(theirs(1, 2, 3), 9));
  expect(region().scrollTop).toBe(600);
  height.mockRestore();
  all.mockRestore();
});

test("a suggested reply goes in with Tab or its button, only while the box is empty", () => {
  function Suggested() {
    const [text, setText] = useState("");
    return (
      <ReplyBox
        text={text}
        onTextChange={setText}
        suggestion="Sí, venga a las 9."
        isSending={false}
        sendConfirm="Le manda la respuesta"
        onSend={vi.fn()}
      />
    );
  }
  render(<Suggested />);
  const field = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Respuesta" });
  fireEvent.keyDown(field, { key: "Tab", shiftKey: true });
  expect(field.value).toBe("");
  fireEvent.keyDown(field, { key: "Tab" });
  expect(field.value).toBe("Sí, venga a las 9.");
  expect(screen.queryByRole("button", { name: "Usar la respuesta sugerida" })).toBeNull();

  fireEvent.input(field, { target: { value: "" } });
  fireEvent.click(button("Usar la respuesta sugerida"));
  expect(field.value).toBe("Sí, venga a las 9.");
  expect(document.activeElement).toBe(field);
});

test("a lazy voice note gets its file at the press, says once that it failed, and tries again at the next", async () => {
  const onFailed = vi.fn();
  const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(function (
    this: HTMLMediaElement,
  ) {
    this.dispatchEvent(new Event("play"));
    return Promise.reject(new DOMException("No", "NotSupportedError"));
  });
  onTestFinished(() => play.mockRestore());
  const { container } = render(
    <VoiceNote side="theirs" src="/a" seconds={null} isLazy onFailed={onFailed} />,
  );
  const audio = container.querySelector("audio");
  expect(audio?.hasAttribute("src")).toBe(false);
  await act(async () => button("Escuchar").click());
  expect(audio?.getAttribute("src")).toBe("/a");
  fireEvent.error(audio!);
  expect(onFailed).toHaveBeenCalledTimes(1);
  await act(async () => button("Escuchar").click());
  expect(onFailed).toHaveBeenCalledTimes(2);
});

function Reply(props: Partial<ReplyBoxProps> & { onSend: () => void; onRecord: () => void }) {
  const [text, setText] = useState("");
  const [isOpen, setOpen] = useState(false);
  return (
    <ReplyBox
      text={text}
      onTextChange={setText}
      isSending={props.isSending ?? false}
      sendConfirm="Le manda la respuesta"
      onSend={props.onSend}
      voice={{
        isOpen,
        seconds: isOpen ? 8 : null,
        isCutShort: false,
        isBusy: false,
        sendConfirm: "Le manda la voz",
        onRecord: () => {
          setOpen(true);
          props.onRecord();
        },
        onDiscard: () => setOpen(false),
        onSend: props.onSend,
      }}
    />
  );
}

test("the microphone gives its place to the send button once something is written", () => {
  const onSend = vi.fn();
  render(<Reply onSend={onSend} onRecord={vi.fn()} />);
  const field = screen.getByRole("textbox", { name: "Respuesta" });
  expect(screen.queryByRole("button", { name: "Enviar" })).toBeNull();
  fireEvent.input(field, { target: { value: "  " } });
  fireEvent.keyDown(field, { key: "Enter" });
  expect(onSend).not.toHaveBeenCalled();

  fireEvent.input(field, { target: { value: "Sí" } });
  expect(screen.queryByRole("button", { name: "Grabar un mensaje de voz" })).toBeNull();
  fireEvent.click(button("Enviar"));
  expect(onSend).toHaveBeenCalledTimes(1);
  expect(document.activeElement).toBe(field);
});

test("Enter sends with a keyboard and only adds a line by touch", () => {
  const onSend = vi.fn();
  const first = render(<Reply onSend={onSend} onRecord={vi.fn()} />);
  const type = () => {
    const field = screen.getByRole("textbox", { name: "Respuesta" });
    fireEvent.input(field, { target: { value: "Sí" } });
    fireEvent.keyDown(field, { key: "Enter" });
  };
  type();
  expect(onSend).toHaveBeenCalledTimes(1);
  first.unmount();
  isTouch = true;
  render(<Reply onSend={onSend} onRecord={vi.fn()} />);
  type();
  expect(onSend).toHaveBeenCalledTimes(1);
});

test("sending a file alone by touch does not open the keyboard", () => {
  isTouch = true;
  const onSend = vi.fn();
  render(
    <ReplyBox
      text=""
      onTextChange={vi.fn()}
      isSending={false}
      sendConfirm="Le manda la respuesta"
      onSend={onSend}
      file={{
        label: "Adjuntar un PDF",
        chosen: new File(["x"], "lista.pdf", { type: "application/pdf" }),
        onChange: vi.fn(),
        accept: ["application/pdf"],
        maxSize: 1000,
        onReject: vi.fn(),
      }}
    />,
  );
  fireEvent.click(button("Enviar"));
  expect(onSend).toHaveBeenCalledTimes(1);
  expect(document.activeElement).toBe(button("Adjuntar un PDF"));
});

test("recording takes the box's place, and the focus never gets lost", () => {
  render(<Reply onSend={vi.fn()} onRecord={vi.fn()} />);
  fireEvent.click(button("Grabar un mensaje de voz"));
  expect(screen.getByText("Grabando")).toBeTruthy();
  expect(screen.getByText("0:08")).toBeTruthy();
  expect(document.activeElement).toBe(button("Enviar el mensaje de voz"));
  fireEvent.click(button("Descartar el mensaje de voz"));
  expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Respuesta" }));
});

test("one voice note at a time is heard", async () => {
  const paused = new Map<HTMLMediaElement, boolean>();
  const isPaused = vi
    .spyOn(HTMLMediaElement.prototype, "paused", "get")
    .mockImplementation(function (this: HTMLMediaElement) {
      return paused.get(this) ?? true;
    });
  const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(function (
    this: HTMLMediaElement,
  ) {
    paused.set(this, false);
    this.dispatchEvent(new Event("play"));
    return Promise.resolve();
  });
  const pause = vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(function (
    this: HTMLMediaElement,
  ) {
    paused.set(this, true);
    this.dispatchEvent(new Event("pause"));
  });
  onTestFinished(() => {
    isPaused.mockRestore();
    play.mockRestore();
    pause.mockRestore();
  });
  const { unmount } = render(
    <>
      <VoiceNote side="theirs" src="/a" seconds={14} />
      <VoiceNote side="ours" src="/b" seconds={65} />
    </>,
  );
  expect(screen.getByText("1:05")).toBeTruthy();
  const names = () => screen.getAllByRole("button").map((one) => one.getAttribute("aria-label"));
  const [first, second] = screen.getAllByRole("button");
  await act(async () => first?.click());
  expect(names()).toEqual(["Pausar", "Escuchar"]);
  await act(async () => second?.click());
  expect(names()).toEqual(["Escuchar", "Pausar"]);

  // Leaving the conversation stops it too.
  unmount();
  expect([...paused.values()]).toEqual([true, true]);
});

test("a voice note whose length nobody knows says so", () => {
  render(<VoiceNote side="theirs" src="/a" seconds={null} />);
  expect(screen.getByText("--:--")).toBeTruthy();
});

test("taking the file out leaves the focus on the text", () => {
  function WithFile() {
    const [chosen, setChosen] = useState<File | null>(new File(["x"], "lista.pdf"));
    return (
      <ReplyBox
        text=""
        onTextChange={vi.fn()}
        isSending={false}
        sendConfirm="Le manda la respuesta"
        onSend={vi.fn()}
        file={{
          label: "Adjuntar",
          chosen,
          onChange: setChosen,
          accept: ["application/pdf"],
          maxSize: 100,
          onReject: vi.fn(),
        }}
      />
    );
  }
  render(<WithFile />);
  const remove = button("Quitar el archivo");
  remove.focus();
  fireEvent.click(remove);
  expect(screen.queryByText("lista.pdf")).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Respuesta" }));
});
