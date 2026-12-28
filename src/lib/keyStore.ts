// The dashboard stores no key. A session is the server's HttpOnly cookie, which no script can read,
// and the dashboard token of the sign-in's answer, which every request carries beside it. A browser
// sends the cookie to every port of its host name but keeps localStorage apart for each, so the
// cookie alone is no session. This module keeps that token, and carries the sign-out to the other
// tabs of the same dashboard, which share both.

const SIGNED_OUT = "signed-out";

// One token and one channel for each path, as the cookie is: a proxy may serve several dashboards
// under one origin.
const path = () => new URL(".", location.href).pathname;
const tokenName = () => `cooker-dashboard-token:${path()}`;
const channelName = () => `cooker.session:${path()}`;

/** Runs `act` on the storage; null where the browser blocks it. */
function stored<T>(act: (storage: Storage) => T): T | null {
  try {
    return act(localStorage);
  } catch {
    return null;
  }
}

/** Read afresh each time: another tab may have signed in since. */
export const dashboardToken = () => stored((storage) => storage.getItem(tokenName()));
export const keepToken = (token: string) =>
  stored((storage) => storage.setItem(tokenName(), token));
export const dropToken = () => stored((storage) => storage.removeItem(tokenName()));

function channel(): BroadcastChannel | null {
  try {
    return new BroadcastChannel(channelName());
  } catch {
    return null;
  }
}

/** Sign-out: drop the token and tell the other tabs to sign out too. */
export function forget() {
  dropToken();
  const out = channel();
  out?.postMessage(SIGNED_OUT);
  out?.close();
}

/**
 * Run `listener` when a tab signs out. The signing-out tab hears its own message too, through this
 * second channel object; the listener must ignore it there. Returns the unsubscribe function.
 */
export function onForgotten(listener: () => void): () => void {
  const into = channel();
  if (!into) return () => {};
  into.onmessage = (event: MessageEvent) => {
    if (event.data === SIGNED_OUT) listener();
  };
  return () => into.close();
}
