import { liveMessageTopics } from "#/lib/live-updates.ts";
import type { LiveTopic } from "#/lib/live-updates.ts";
import { liveCallerHeader } from "#/organization/live-channel.ts";
import type { OrganizationStub } from "#/organization/organization.test-support.ts";

/**
 * A member's live channel, opened as the Worker opens it for a verified
 * session: `next()` resolves with the topics of the next signal, in order, and
 * `closed` with the close code when the object closes the socket.
 */
export async function openLiveSocket(organization: OrganizationStub, caller: { userId: string }) {
  const response = await organization.fetch("https://organization.test/live", {
    headers: { upgrade: "websocket", [liveCallerHeader]: caller.userId },
  });
  const socket = response.webSocket;
  if (!socket) {
    throw new Error(`no socket: ${response.status}`);
  }
  socket.accept();
  const received: LiveTopic[][] = [];
  const waiting: ((topics: LiveTopic[]) => void)[] = [];
  const closed = new Promise<number>((resolve) => {
    socket.addEventListener("close", (event) => resolve(event.code));
  });
  socket.addEventListener("message", (event) => {
    const topics = [...liveMessageTopics(event.data)];
    const waiter = waiting.shift();
    if (waiter) {
      waiter(topics);
    } else {
      received.push(topics);
    }
  });
  return {
    closed,
    next: () => {
      const topics = received.shift();
      return topics
        ? Promise.resolve(topics)
        : new Promise<LiveTopic[]>((resolve) => {
            waiting.push(resolve);
          });
    },
  };
}
