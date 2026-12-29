// Leaving the app on its own, such as a reload because the session ended, which no form may hold back.

let isLeaving = false;

/** Before the app reloads itself: what was written in a dialog is no longer asked about. */
export function leaveWithoutAsking() {
  isLeaving = true;
}

export const asksBeforeUnload = () => !isLeaving;
