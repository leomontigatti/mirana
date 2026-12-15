// The pause the assistant types for before each message it sends, and the
// wait before it renews its typing during a turn (docs/domain/assistant.md §
// Pace), alone in their module so the object's tests
// (`typing-pause.test-support.ts`) record them instead of waiting.

/** Waits `ms` milliseconds while the patient sees the assistant typing. */
export function typingPause(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/** Waits `ms` milliseconds before the assistant renews its typing, or until `signal` aborts. */
export function typingRenewalWait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}
