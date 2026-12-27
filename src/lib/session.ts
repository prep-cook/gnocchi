import {
  ApiError,
  ConnectionError,
  connect,
  disconnect,
  request,
  type SessionHooks,
} from "./api/client.ts";
import type { components } from "./api/openapi.gen.ts";
import { startPasskeySignIn } from "./api/passkeys.ts";
import { routes } from "./api/routes.ts";
import { t } from "./i18n.ts";
import { dashboardToken, dropToken, forget, keepToken } from "./keyStore.ts";
import { dismissNotice, dismissNotices, notify } from "./notify.ts";
import { getPasskey } from "./passkey.ts";
import { isCancelled, passkeyErrorText } from "./passkeyErrors.ts";

type SignedIn = components["schemas"]["SignedIn"];

/** Sign-in failed; `message` says what to do about it. */
export class SignInError extends Error {}

/** The notice that the last session ended, which stays on screen until a new one starts. */
let rejected: number | null = null;

/**
 * A 401 while signed in: the session expired, was revoked, or the management key changed. The tab
 * signs out and says why, once; useAction's failureNotice stays quiet about the same answer.
 */
export function rejectSession(signedIn: boolean, endSession: () => void) {
  if (!signedIn) return;
  endSession();
  rejected = notify("error", t("app.signIn.rejected"));
}

let signOuts = 0;

/** Cancel checks already in progress, so a sign-out in any tab cannot be undone by a late answer. */
export function cancelSignIns() {
  signOuts++;
}

// The latest revocation; a sign-in in this tab waits for it, so it cannot end the new session.
// ponytail: tabs do not wait for each other's revocation. A tab already on the sign-in page that
// signs in while another tab's sign-out still awaits its last requests can lose that new session.
// Upgrade path: a Web Locks lock around sign-in and revocation, once the dashboard needs a secure
// context (locks are unavailable over plain HTTP).
let revoking: Promise<unknown> = Promise.resolve();

/**
 * Sign out: end the server session once `before` settles (the requests a sign-out still sends with
 * the session, cancelling a pending account sign-in, go first), then tell the other tabs. Resolves
 * once the server confirmed, or answered 401 because the session had already ended. Otherwise it
 * rejects and tells no tab: the session may still be live, so the tab stays signed in.
 */
export function revokeSession(before: Promise<unknown> = Promise.resolve()) {
  return endSession(before).then(() => forget());
}

/** End the session the cookie holds once `before` settles; a sign-in in this tab waits for it. */
function endSession(before: Promise<unknown> = Promise.resolve()) {
  const done = before
    .catch(() => undefined)
    .then(() => request(routes.signOut, { outside: {} }))
    .catch((e: unknown) => {
      if (!(e instanceof ApiError && e.status === 401)) throw e;
    })
    .then(() => void dropToken());
  revoking = done.catch(() => undefined);
  return done;
}

/**
 * The session a sign-in asks for: 30 days instead of 7 with `remember`, and a cookie scoped to the
 * dashboard's own path, which a reverse proxy may prefix.
 */
const terms = (remember: boolean): components["schemas"]["SignIn"] => ({
  remember,
  path: new URL(".", location.href).pathname,
});

/**
 * Sign in with `secret`: the key goes once, in the header of the session request, and the server
 * answers with an HttpOnly cookie and a dashboard token that every later request carries. No copy
 * of the key is kept.
 * Aborting `signal` gives up the check, which counts as a server that could not be reached.
 */
export function openSession(
  secret: string,
  remember: boolean,
  hooks: SessionHooks,
  signal?: AbortSignal,
) {
  const call = { body: terms(remember), signal, outside: { key: secret } };
  return exchange(signOuts, () => request<SignedIn>(routes.signIn, call), hooks, signal);
}

/**
 * Sign in with a passkey: the server's options, the browser's prompt, then its answer for the same
 * session a key gets. A cancelled prompt rejects with the browser's own error (`isCancelled`).
 * `finishing` runs as that answer is asked for: from then on the server may open a session.
 */
export async function openPasskeySession(
  remember: boolean,
  hooks: SessionHooks,
  signal: AbortSignal,
  finishing: () => void,
) {
  const at = signOuts;
  let body: components["schemas"]["PasskeyAssertion"];
  try {
    const { ceremony_id, public_key } = await startPasskeySignIn(terms(remember), signal);
    stopIfSignedOut(at);
    body = { ceremony_id, credential: await getPasskey(public_key, signal) };
  } catch (e) {
    throw isCancelled(e) ? e : failure(e, at, signal);
  }
  const finish = () => {
    finishing();
    return request<SignedIn>(routes.finishPasskeySignIn, { body, signal, outside: {} });
  };
  await exchange(at, finish, hooks, signal);
}

/**
 * Trade a proof for a session with `ask`, keep its token, then start this tab's session. A sign-out
 * elsewhere since `at`, the count when the sign-in began, cancels it and ends the session it opened.
 */
async function exchange(
  at: number,
  ask: () => Promise<SignedIn>,
  hooks: SessionHooks,
  signal?: AbortSignal,
) {
  await revoking;
  stopIfSignedOut(at);
  let opened: SignedIn;
  try {
    opened = await ask();
  } catch (e) {
    throw failure(e, at, signal);
  }
  try {
    stopIfSignedOut(at);
    keepToken(opened.dashboard_token);
    await enter(at, hooks, signal, true);
  } catch (e) {
    // The server opened a session that this tab will not use, so it ends here. That holds after a
    // sign-out elsewhere too: its revocation may have gone out before the browser stored this
    // sign-in's cookie, and the tab cannot tell.
    dropToken();
    await endSession().catch(() => undefined);
    throw e;
  }
}

/** Resume the session this browser holds, on page load. Fails when there is none. */
export function resumeSession(hooks: SessionHooks, signal?: AbortSignal) {
  // Without its token the cookie is no session, so the server is not asked.
  if (dashboardToken() === null) return Promise.reject(new SignInError(""));
  return enter(signOuts, hooks, signal, false);
}

/** Confirm the server takes the cookie and token as a live session, then start this tab's. */
async function enter(
  at: number,
  hooks: SessionHooks,
  signal: AbortSignal | undefined,
  fresh: boolean,
) {
  try {
    await request(routes.checkSession, { signal, outside: {} });
  } catch (e) {
    // The key was just accepted, so a missing session means the browser refused the cookie.
    if (fresh && at === signOuts && e instanceof ApiError && e.status === 401)
      throw new SignInError(t("app.signIn.cookieBlocked"));
    throw failure(e, at, signal);
  }
  // The tab that signed out ended the session; this one only stops.
  stopIfSignedOut(at);
  if (rejected !== null) dismissNotice(rejected);
  rejected = null;
  connect(hooks);
}

/** Ends this tab's session: its requests stop, and its notices go. */
export function closeSession() {
  disconnect();
  dismissNotices();
}

function stopIfSignedOut(at: number) {
  if (at !== signOuts) throw new SignInError(t("app.signIn.signedOutElsewhere"));
}

function failure(e: unknown, at: number, signal?: AbortSignal) {
  if (at !== signOuts) return new SignInError(t("app.signIn.signedOutElsewhere"));
  const help = signal?.aborted ? t("app.connection.unreachable") : signInHelp(e);
  return new SignInError(help, { cause: e });
}

/**
 * What the sign-in form says when the check on page load fails: the server's refusal of the host
 * name the page is open under, which no key gets past; nothing for any other failure.
 */
export const restoreRefusal = (e: unknown) =>
  e instanceof SignInError &&
  e.cause instanceof ApiError &&
  e.cause.status === 403 &&
  e.message.includes("management.allowed-hosts")
    ? e.message
    : "";

/** What a refused passkey sign-in says; the management key gets past the first two. */
function passkeyHelp(e: ApiError) {
  if (e.code === "passkey_refused") return t("app.signIn.passkeyRefused");
  if (e.code === "store_failed") return t("app.signIn.passkeyFailed");
  return passkeyErrorText(e);
}

/** What to do about a failed sign-in, or a management key refused elsewhere. */
export function signInHelp(e: unknown): string {
  // The browser's own refusal, in its own words and language.
  if (e instanceof DOMException) return t("app.signIn.passkeyFailed");
  if (e instanceof ConnectionError)
    return e.reason === "timeout" ? t("app.connection.timeout") : t("app.connection.unreachable");
  if (!(e instanceof ApiError)) return e instanceof Error ? e.message : String(e);
  const m = e.message;
  if (/key not set/.test(m)) return t("app.signIn.apiOff");
  if (/remote management disabled/.test(m)) return t("app.signIn.remoteDisabled");
  if (/banned/i.test(m)) return t("app.signIn.banned", { message: m });
  if (e.path.includes("/passkey")) return passkeyHelp(e) ?? m;
  if (e.status === 401) return t("app.signIn.wrongKey");
  return m;
}
