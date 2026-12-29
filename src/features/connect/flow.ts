// The pure parts of a provider sign-in: whose page it is on, whether a sign-in link may be opened,
// and which account a finished sign-in added.
import type { Credential } from "../../lib/api/credentials.ts";
import { label, provider } from "../../lib/credentials.ts";
import { signInProviders } from "../../lib/signInProviders.ts";

// The server catches these providers' redirects on its local callback port when asked.
const forwarded = new Set(["claude", "codex", "antigravity", "xai", "devin"]);
export const isForwarded = (p: string) => forwarded.has(p);

export type Phase = "wait" | "verifying" | "ok" | "refused" | "error" | "unknown";

const owners: Record<string, string> = { codex: "OpenAI", copilot: "GitHub" };
/** Whose page the operator approves on. */
export const owner = (p: string) => owners[p] ?? label(p);

/**
 * The sign-in link as an absolute URL, resolved against the page so a relative link keeps the
 * dashboard's path prefix; null for any scheme but http and https.
 */
export function signInUrl(raw: string, page: string): string | null {
  let url: URL;
  try {
    url = new URL(raw, page);
  } catch {
    return null;
  }
  return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
}

/** A pasted callback address: an absolute http or https URL, never javascript:, file: or mailto:. */
export const isWebAddress = (value: string) =>
  URL.canParse(value) && ["http:", "https:"].includes(new URL(value).protocol);

const isLoopback = (host: string) => ["localhost", "127.0.0.1", "[::1]"].includes(host);

/**
 * Whether the browser ends the sign-in at `url` on a page that does not load: the provider sends it
 * to the browser's own machine, and the server that waits there runs on another, as the dashboard is
 * open at `host`.
 */
export function isLostRedirect(url: string, host: string): boolean {
  const target = new URL(url).searchParams.get("redirect_uri") ?? "";
  return !isLoopback(host) && URL.canParse(target) && isLoopback(new URL(target).hostname);
}

/** Credentials by name, as they were before the sign-in started. */
export type Seen = Map<string, Credential>;

// Only built-in providers are matched.
const mine = (p: string, seen: Seen | null, now: Credential[] | null) =>
  seen && now && signInProviders.includes(p) ? now.filter((c) => provider(c) === p) : [];

/** After a confirmed sign-in: the one new account of this provider, else the one rewritten. */
export function signedInAccount(p: string, seen: Seen | null, now: Credential[] | null) {
  const list = mine(p, seen, now);
  const fresh = list.filter((c) => !seen!.has(c.name));
  if (fresh.length) return fresh.length === 1 ? fresh[0] : null;
  const changed = list.filter((c) => seen!.get(c.name)?.updated_at !== c.updated_at);
  return changed.length === 1 ? changed[0] : null;
}
