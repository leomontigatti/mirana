import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

import {
  invalidateTopic,
  liveMessageTopics,
  livePath,
  liveReconnectEvent,
  reconnectDelayMs,
  topicsToRefresh,
} from "#/lib/live-updates.ts";
import type { LiveEvent } from "#/lib/live-updates.ts";

/**
 * Holds the signed-in shell's live channel (docs/adr/0016-live-updates-by-signal.md): one
 * WebSocket to the organization's object, which names the topics that changed.
 * Each signal reads the queries of its topics again; a connection that opens,
 * and a hidden tab that shows, read every live query again, since signals may
 * have been missed. A dropped connection is retried with backoff.
 */
export function useLiveUpdates() {
  const queryClient = useQueryClient();

  useEffect(() => {
    let socket: WebSocket | null = null;
    let failures = 0;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;

    function refresh(event: LiveEvent) {
      for (const topic of topicsToRefresh(event)) {
        void invalidateTopic(queryClient, topic);
      }
    }

    function connect() {
      const url = new URL(livePath, window.location.href);
      url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
      const opened = new WebSocket(url);
      socket = opened;
      opened.addEventListener("open", () => {
        failures = 0;
        refresh({ kind: "connected" });
      });
      opened.addEventListener("message", (event) => {
        refresh({ kind: "signal", topics: liveMessageTopics(event.data) });
      });
      opened.addEventListener("close", () => {
        if (stopped || socket !== opened) {
          return;
        }
        socket = null;
        failures += 1;
        retry = setTimeout(connect, reconnectDelayMs(failures));
      });
    }

    function reconnectNow() {
      if (socket || stopped) {
        return;
      }
      clearTimeout(retry);
      failures = 0;
      connect();
    }

    function onVisibilityChange() {
      if (document.visibilityState === "visible") {
        refresh({ kind: "visible" });
      }
    }

    connect();
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener(liveReconnectEvent, reconnectNow);
    return () => {
      stopped = true;
      clearTimeout(retry);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener(liveReconnectEvent, reconnectNow);
      const open = socket;
      if (open?.readyState === WebSocket.CONNECTING) {
        open.addEventListener("open", () => open.close());
      } else {
        open?.close();
      }
    };
  }, [queryClient]);
}
