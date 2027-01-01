// Testing an upstream API key with the cheapest request that proves it: the provider's model list,
// sent by the server (POST /probes). No chat request.
import { ApiError, ConnectionError } from "./api/client.ts";
import type { components } from "./api/openapi.gen.ts";
import { callProvider } from "./api/requests.ts";
import {
  askedAddress,
  asksModels,
  isHttpUrl,
  isMoved,
  proxyOf,
  type GroupDraft,
  type KeyDraft,
} from "./groupDraft.ts";
import type { Family, Group } from "./providerGroups.ts";
import { isMaskedProxy, joinProxy, noProxy } from "./proxyAddress.ts";
import { errorText } from "./serverErrors.ts";

/** The key to test: the one typed now (`secret`), or the one the server has stored. */
export type KeyInput = {
  family: Family;
  /** The address the form shows; empty for the provider's own. */
  baseUrl: string;
  secret: string;
  /** The stored key the field would keep; `isMoved` where the form sends it somewhere else. */
  stored?: { authIndex?: string; isMoved: boolean };
  proxyUrl?: string;
  /** A proxy is stored for the key, but this page cannot read its password. */
  isProxyHidden?: boolean;
};

/** A proxy as a test can use it: the server masks a stored password. */
export const storedProxy = (value: unknown): Pick<KeyInput, "proxyUrl" | "isProxyHidden"> =>
  typeof value === "string" && isMaskedProxy(value)
    ? { isProxyHidden: true }
    : { proxyUrl: typeof value === "string" ? value : undefined };

/** What a test of one key of a group's form sends: the typed key, or else the stored one it keeps. */
export function testInput(
  { family, draft, stored }: { family: Family; draft: GroupDraft; stored?: Group },
  key: KeyDraft,
): KeyInput {
  const kept = key.id ? stored?.keys?.find((k) => k["@id"] === key.id) : undefined;
  const proxy = joinProxy(draft.proxy ?? noProxy, proxyOf(stored));
  return {
    family,
    baseUrl: draft.baseUrl,
    secret: key.secret,
    stored: kept && { authIndex: kept.auth_index, isMoved: isMoved(draft, stored) },
    ...storedProxy(kept?.["proxy-url"] ?? proxy),
  };
}

/** Why a key cannot be tested as the form stands. */
export type KeyProblem = "noKey" | "noUrl" | "badUrl" | "noList" | "moved" | "notInUse";

export type KeyCheck =
  | { status: "works"; models: string[] }
  | { status: "refused"; code: number; message: string }
  /** Another address than the provider's own, without a model list: it says nothing of the key. */
  | { status: "noModelList" }
  | { status: "unreachable" }
  /** It answered, though not with a model list. */
  | { status: "notList" }
  | { status: "untestable"; problem: KeyProblem }
  | { status: "error"; message: string };

export type KeyTestState = KeyCheck | { status: "idle" } | { status: "testing" };

const isGoogle = (family: Family) => family === "gemini" || family === "interactions";

/** Each provider's model list under its base address, asked for in one page. */
function listPath(family: Family) {
  if (family === "claude") return "/v1/models?limit=1000";
  return isGoogle(family) ? "/v1beta/models?pageSize=1000" : "/models";
}

/** The key as the provider reads it, as the server sends it on a request. */
function keyHeaders(family: Family, base: string, key: string): Record<string, string> {
  if (isGoogle(family)) return { "x-goog-api-key": key };
  if (family !== "claude") return { Authorization: `Bearer ${key}` };
  const own = new URL(base).host === "api.anthropic.com";
  return {
    "anthropic-version": "2023-06-01",
    ...(own ? { "x-api-key": key } : { Authorization: `Bearer ${key}` }),
  };
}

/** What keeps the stored key from being sent: the browser does not have it, the server has. */
function storedProblem(input: KeyInput): KeyProblem | undefined {
  const { stored } = input;
  if (!stored) return "noKey";
  // The server asks for a key again before it goes to another address; so does this.
  if (stored.isMoved) return "moved";
  return stored.authIndex ? undefined : "notInUse";
}

/**
 * The request that tests `input`. A stored key is masked in the browser, so the server puts it in
 * place of `$TOKEN$`.
 */
export function probeOf(input: KeyInput): components["schemas"]["ProbeRequest"] | KeyProblem {
  const { family, proxyUrl } = input;
  // Vertex has no model list an API key can read.
  if (family === "vertex") return "noList";
  const secret = input.secret.trim();
  const problem = secret ? undefined : storedProblem(input);
  if (problem) return problem;
  const base = askedAddress(family, input.baseUrl);
  if (!base) return "noUrl";
  if (!isHttpUrl(base)) return "badUrl";
  return {
    method: "GET",
    url: `${base}${listPath(family)}`,
    header: keyHeaders(family, base, secret || "$TOKEN$"),
    ...(!secret && { auth_index: input.stored?.authIndex }),
    ...(proxyUrl && { proxy_url: proxyUrl }),
  };
}

const parsed = (body: string): Record<string, unknown> => {
  try {
    const value: unknown = JSON.parse(body);
    return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
};

/** A name the model fields can hold. */
const isModelName = (name: unknown): name is string =>
  typeof name === "string" && /^[^\s=,，]+$/.test(name);

/**
 * The model IDs a list answers with, OpenAI's and Anthropic's `data` or Google's `models`; undefined
 * for a body that is no such list. An ID that holds the typed key is left out.
 */
export function modelsOf(body: string, secret = ""): string[] | undefined {
  const { data, models } = parsed(body);
  const list = Array.isArray(data) ? data : Array.isArray(models) ? models : undefined;
  if (!list) return undefined;
  const names = list.map((m: { id?: unknown; name?: unknown } | null) => {
    if (typeof m?.id === "string") return m.id;
    return typeof m?.name === "string" ? m.name.replace(/^models\//, "") : "";
  });
  const key = secret.trim();
  return [...new Set(names.filter(isModelName))].filter((name) => !key || !name.includes(key));
}

const WORDS = 300;

/**
 * What the provider says about a refusal, without the key that was typed should it say it back.
 * Nothing for a stored key: its words can hold it, and the browser does not have it to take it out.
 */
function providerWords(body: string, secret: string) {
  if (!secret.trim()) return "";
  const { error, message, detail } = parsed(body);
  const said = [(error as { message?: unknown } | null)?.message, error, message, detail].find(
    (words): words is string => typeof words === "string",
  );
  const words = (said ?? body).trim();
  const safe = words.replaceAll(secret.trim(), "…");
  return safe.length > WORDS ? `${safe.slice(0, WORDS)}…` : safe;
}

export async function testKey(input: KeyInput): Promise<KeyCheck> {
  const call = probeOf(input);
  if (typeof call === "string") return { status: "untestable", problem: call };
  try {
    const { status_code: code, body } = await callProvider(call);
    if ((code === 404 || code === 405) && asksModels(input.family, input.baseUrl))
      return { status: "noModelList" };
    if (code < 200 || code >= 300)
      return { status: "refused", code, message: providerWords(body, input.secret) };
    const models = modelsOf(body, input.secret);
    return models ? { status: "works", models } : { status: "notList" };
  } catch (error) {
    // 502: the server got no answer; a timeout: none within this page's limit.
    const isSilent =
      (error instanceof ApiError && error.status === 502) ||
      (error instanceof ConnectionError && error.reason === "timeout");
    return isSilent ? { status: "unreachable" } : { status: "error", message: errorText(error) };
  }
}

/**
 * Whether the result of testing `input` came from a request that left out the stored proxy. With a
 * stored key the server adds the proxy itself; with a typed one it does not know whose it is.
 */
export const skippedProxy = (input: KeyInput, { status }: KeyTestState) =>
  !!input.isProxyHidden &&
  !!input.secret.trim() &&
  status !== "idle" &&
  status !== "testing" &&
  status !== "untestable";

/**
 * One key's test, apart from React. `about` is everything the test sends: once it differs, the old
 * result is dropped, and so is an answer still on its way. A second press while it runs does nothing.
 * `onModelList` hears whether the address has a model list from an answer that is shown, no other.
 */
export function createKeyTest(show: (state: KeyTestState) => void) {
  let about = "";
  let change = 0;
  let isRunning = false;
  const follow = (next: string) => {
    if (next === about) return;
    about = next;
    change++;
    isRunning = false;
    show({ status: "idle" });
  };
  return {
    follow,
    async run(next: string, ask: () => Promise<KeyCheck>, onModelList?: (has: boolean) => void) {
      follow(next);
      if (isRunning) return;
      isRunning = true;
      const at = change;
      show({ status: "testing" });
      const result = await ask();
      if (at !== change) return;
      isRunning = false;
      show(result);
      if (result.status === "works" || result.status === "noModelList")
        onModelList?.(result.status === "works");
    },
  };
}

/**
 * `typed`, one model per line, with the listed models it does not name added at its end; nothing
 * typed is removed.
 */
export function addModels(typed: string, listed: readonly string[]) {
  const named = new Set(typed.split(/[\n=]/).map((name) => name.trim()));
  const added = listed.filter((name) => !named.has(name));
  return [typed, ...added].filter(Boolean).join("\n");
}
