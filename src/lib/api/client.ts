import { t } from "../i18n.ts";
import { dashboardToken, dropToken } from "../keyStore.ts";
import { apiVersionValues } from "./openapi.gen.ts";
import type { Route } from "./routes.ts";

// The browser holds the sign-in as an HttpOnly session cookie the server set, beside the dashboard
// token the sign-in answered; no script here sees a key after sign-in. Requests go only to the
// server that served this page: the API sits next to it (/management.html -> /admin, also under a
// reverse-proxy path prefix).
export const base = new URL(".", location.href).href.replace(/\/$/, "");
// The version of /admin/v0 this dashboard was built for; a server of another one answers 406.
const [apiVersion] = apiVersionValues;

export type SessionHooks = {
  /** The server rejected the key (401). */
  unauthorized(): void;
  /** Build headers of the latest answer, or null when the server could not be reached. */
  server(build: ServerBuild | null): void;
};

/** X-Ck-Version, X-Ck-Commit and X-Ck-Build-Date; empty when the header is absent. */
export type ServerBuild = { version: string; commit: string; built: string };

let connected = false;
// Bumped on every sign-in and sign-out, so an answer that belongs to the old session is dropped.
let revision = 0;
let hooks: SessionHooks = { unauthorized() {}, server() {} };

/** Tells later whether the session that stands now still does. */
export function sessionMark() {
  const at = revision;
  return () => at === revision;
}

export function connect(sessionHooks: SessionHooks) {
  connected = true;
  hooks = sessionHooks;
  revision++;
  resetCapabilities();
}

export function disconnect() {
  connected = false;
  revision++;
  resetCapabilities();
}

type ErrorDetails = {
  resource?: string;
  pointer?: string;
  pointers?: string[];
  verify?: string;
  retryAfter?: number;
};

function errorDetails(value: unknown): ErrorDetails {
  if (!value || typeof value !== "object") return {};
  return {
    resource:
      "resource" in value && typeof value.resource === "string" ? value.resource : undefined,
    pointer: "pointer" in value && typeof value.pointer === "string" ? value.pointer : undefined,
    pointers:
      "pointers" in value && Array.isArray(value.pointers)
        ? value.pointers.filter(
            (pointer: unknown): pointer is string => typeof pointer === "string",
          )
        : undefined,
    verify: "verify" in value && typeof value.verify === "string" ? value.verify : undefined,
  };
}

type Failure = { errors?: { code?: string; detail?: string }[] };

/** What a failed answer says: `{errors: [{code, detail, resource?, pointer?, pointers?, verify?}]}`. */
function failure(body: Failure | null) {
  const error = body?.errors?.[0];
  const message =
    error?.code === "api.version_mismatch" ? t("app.connection.versionMismatch") : error?.detail;
  return { message, code: error?.code, details: errorDetails(error) };
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly method: string;
  readonly path: string;
  readonly resource: string | undefined;
  readonly pointer: string | undefined;
  readonly pointers: readonly string[];
  /** Where to verify the account that the provider refused for that. */
  readonly verify: string | undefined;
  /** Seconds until the server takes the request again, where it says so (429). */
  readonly retryAfter: number | undefined;
  constructor(
    message: string,
    status: number,
    code: string,
    route: Route,
    details: ErrorDetails = {},
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.method = route.method;
    this.path = route.path;
    this.resource = details.resource;
    this.pointer = details.pointer;
    this.pointers = details.pointers ?? (details.pointer ? [details.pointer] : []);
    this.verify = details.verify;
    this.retryAfter = details.retryAfter;
  }
  /**
   * The server does not implement this route or method: 501, 405, an empty 404, or the
   * `unknown_route` of /admin. The 501 `quota.no_provider` is about one account, not the route.
   */
  get notImplemented() {
    const noRoute = this.status === 404 && (!this.code || this.code === "unknown_route");
    const noMethod = this.status === 501 && this.code !== "quota.no_provider";
    return noMethod || this.status === 405 || noRoute;
  }
}

/** No answer to show: not signed in, the session changed, the server is unreachable or too slow. */
export class ConnectionError extends Error {
  readonly reason: "signed-out" | "session-changed" | "unreachable" | "timeout";
  constructor(reason: ConnectionError["reason"]) {
    super(reason);
    this.reason = reason;
  }
}

// "METHOD /pattern" of every route this server answered as not implemented, this session.
const missing = new Set<string>();
const listeners = new Set<() => void>();
const routeId = (route: Route) => `${route.method} ${route.path}`;

function resetCapabilities() {
  if (!missing.size) return;
  missing.clear();
  for (const listener of listeners) listener();
}

/** False once the server answered this route as not implemented. */
export const available = (route: Route) => !missing.has(routeId(route));

export function onCapabilityChange(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export type Call = {
  /** `{name}` segments are percent-encoded; a `{*name}` remainder is inserted as given. */
  params?: Record<string, string>;
  query?: Record<string, string | number | boolean | undefined>;
  /** JSON-encoded unless it is FormData, or a Blob that already holds the JSON. */
  body?: unknown;
  /** Sent as given: the condition of a write. */
  headers?: Record<string, string>;
  /** Aborting it drops the request, so the latest read of a value wins. */
  signal?: AbortSignal;
  /** Gets the answer's headers, for a value the server sends only there. */
  onHeaders?: (headers: Headers) => void;
  as?: "json" | "text" | "blob";
  /** The revision a write replaces, sent as If-Match. */
  ifMatch?: number;
  /** Sent while signed out: the session routes. `key` goes only with the sign-in itself. */
  outside?: { key?: string };
  /**
   * The management key typed again, sent beside the session cookie. A 401 may then mean the key, so
   * it does not end the session here: the caller finds out which it was.
   */
  key?: string;
};

function url(route: Route, call: Call) {
  const path = route.path.replace(/\{(\*?)(\w+)\}/g, (_, rest: string, name: string) => {
    const value = call.params?.[name];
    if (value === undefined) throw new Error(`Missing path parameter ${name} for ${route.path}`);
    return rest ? value : encodeURIComponent(value);
  });
  const query = new URLSearchParams();
  for (const [k, v] of Object.entries(call.query ?? {}))
    if (v !== undefined) query.set(k, String(v));
  const search = query.size ? `?${query}` : "";
  return { path, href: `${base}${path}${search}` };
}

/**
 * The key goes only with the sign-in request and the two passkey writes that ask for it again;
 * everything else rides the session cookie. The server accepts the cookie only with the session's
 * token in X-Ck-Dashboard, which another port of this host cannot read, and which an image, form or
 * other origin cannot send. A request that needs no session may carry any value.
 */
function headersFor(path: string, call: Call, token: string | null) {
  const headers: Record<string, string> = { ...call.headers, "X-Ck-Dashboard": token ?? "1" };
  if (path.startsWith("/admin/v0/")) headers["Ck-API-Version"] = apiVersion;
  if (call.ifMatch !== undefined) headers["If-Match"] = `"${call.ifMatch}"`;
  const key = call.key ?? call.outside?.key;
  if (key !== undefined) headers.Authorization = `Bearer ${key}`;
  if (call.body !== undefined && !(call.body instanceof FormData))
    headers["Content-Type"] = "application/json";
  return headers;
}

/**
 * A refresh waits for the provider, and a write of the same account waits for the refresh; what a
 * drain takes off the queue is lost if it is cut short.
 */
const isLong = (route: Route, path: string) =>
  (route.method !== "GET" && path.includes("/credentials")) ||
  path.includes("/refresh") ||
  path.endsWith("/queue/drain");

async function send(route: Route, call: Call, token: string | null) {
  if (!connected && !call.outside) throw new ConnectionError("signed-out");
  const at = revision;
  const { path, href } = url(route, call);
  const isEncoded = call.body instanceof FormData || call.body instanceof Blob;
  const headers = headersFor(path, call, token);
  const timeout = AbortSignal.timeout(isLong(route, path) ? 300_000 : 30_000);
  let response: Response;
  try {
    response = await fetch(href, {
      method: route.method,
      headers,
      body:
        call.body === undefined || isEncoded
          ? (call.body as BodyInit | undefined)
          : JSON.stringify(call.body),
      signal: call.signal ? AbortSignal.any([call.signal, timeout]) : timeout,
      cache: "no-store",
      credentials: "same-origin",
      redirect: "error",
    });
  } catch (e) {
    if (call.signal?.aborted) throw e;
    if (at !== revision) throw new ConnectionError("session-changed");
    hooks.server(null);
    throw new ConnectionError(timeout.aborted ? "timeout" : "unreachable");
  }
  if (at !== revision) throw new ConnectionError("session-changed");
  const header = (name: string) => response.headers.get(name) ?? "";
  hooks.server({
    version: header("x-ck-version"),
    commit: header("x-ck-commit"),
    built: header("x-ck-build-date"),
  });
  return response;
}

/** Acts on a 401 to a request that carried `token`: the session it names may be over. */
function unauthorized(code: string | undefined, call: Call, token: string | null) {
  // A refused passkey or key says nothing about the session.
  const hasKey = (call.key ?? call.outside?.key) !== undefined;
  if (code === "passkey_refused" || hasKey) return;
  // Another tab signed in while this request was out: the answer is about the session before.
  const now = dashboardToken();
  if (now !== null && now !== token) return;
  if (code === "unauthorized") dropToken();
  if (!call.outside) hooks.unauthorized();
}

/** One management request. Errors are ApiError (the server answered) or ConnectionError. */
export async function request<T>(route: Route, call: Call = {}): Promise<T> {
  const at = revision;
  const token = dashboardToken();
  const response = await send(route, call, token);
  const as = call.as ?? "json";
  let value;
  try {
    value = !response.ok
      ? await response.json().catch(() => ({}))
      : as === "blob"
        ? await response.blob()
        : as === "text"
          ? await response.text()
          : response.status === 204
            ? undefined
            : await response.json();
  } catch (e) {
    // A body that breaks off or is not JSON is a failed answer, the same as a failed fetch.
    if (call.signal?.aborted) throw e;
    if (at !== revision) throw new ConnectionError("session-changed");
    hooks.server(null);
    // The request's own timeout also covers reading the body.
    const timedOut = e instanceof DOMException && e.name === "TimeoutError";
    throw new ConnectionError(timedOut ? "timeout" : "unreachable");
  }
  // A body that finishes after sign-out or a reconnect belongs to the old session.
  if (at !== revision) throw new ConnectionError("session-changed");
  if (response.ok) {
    call.onHeaders?.(response.headers);
    return value as T;
  }
  const { message, code, details } = failure(value as Failure | null);
  if (response.status === 401) unauthorized(code, call, token);
  const error = new ApiError(
    String(message || `HTTP ${response.status}`),
    response.status,
    String(code || ""),
    route,
    { ...details, retryAfter: Number(response.headers.get("retry-after")) || undefined },
  );
  if (error.notImplemented && !missing.has(routeId(route))) {
    missing.add(routeId(route));
    for (const listener of listeners) listener();
  }
  throw error;
}
