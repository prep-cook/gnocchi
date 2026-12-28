import type { Data } from "./json.ts";

/** How much of an error log or a failed answer is shown: 200 kB, which a code block still draws at once. */
export const SHOWN_BYTES = 200_000;

/**
 * Usage records also carry IPs and the like: keep display fields only. A failed answer's body is
 * one, for the tab's memory until sign-out and nowhere else.
 */
export type UsageEvent = {
  at: number;
  latency: number;
  ttft: number;
  failed: boolean;
  status: number;
  /** What the client asked for, else the provider's name for it. */
  model: string;
  provider: string;
  auth: string;
  /** The resource id of the client key that asked, which a record holds in place of the key. */
  clientKey: string;
  id: string;
  input: number;
  output: number;
  /** What the provider answered a failed request with, cut at `SHOWN_BYTES`. */
  error?: { text: string; isCut: boolean };
};
type UsageRecord = Data & {
  public_route?: string;
  model?: string;
  provider?: string;
  auth_index?: string;
  api_key?: string;
  request_id?: string;
};

function startOf(text: string) {
  const bytes = new TextEncoder().encode(text);
  if (bytes.length <= SHOWN_BYTES) return { text, isCut: false };
  // The cut can fall inside a character, which then decodes to U+FFFD.
  const start = new TextDecoder().decode(bytes.subarray(0, SHOWN_BYTES)).replace(/\uFFFD+$/, "");
  return { text: start, isCut: true };
}

export function cleanEvent(raw: UsageRecord): UsageEvent {
  const body = raw.failed === true ? (raw.fail as Data | undefined)?.body : undefined;
  const t = Date.parse(String(raw.timestamp));
  return {
    at: Number.isNaN(t) ? Date.now() : t,
    latency: Number(raw.latency_ms) || 0,
    ttft: Number(raw.ttft_ms) || 0,
    failed: raw.failed === true,
    status: Number((raw.fail as Data | undefined)?.status_code) || (raw.failed === true ? 0 : 200),
    model: String(raw.public_route || raw.model || "unknown"),
    provider: String(raw.provider || "unknown"),
    auth: String(raw.auth_index || ""),
    clientKey: String(raw.api_key || ""),
    id: String(raw.request_id || ""),
    input: Number((raw.tokens as Data | undefined)?.input_tokens) || 0,
    output: Number((raw.tokens as Data | undefined)?.output_tokens) || 0,
    ...(typeof body === "string" && body && { error: startOf(body) }),
  };
}
