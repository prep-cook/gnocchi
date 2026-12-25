import type { Data } from "./json.ts";

// Usage records also carry client keys, IPs, and response bodies. Keep display fields only.
export type UsageEvent = {
  at: number;
  latency: number;
  ttft: number;
  failed: boolean;
  status: number;
  model: string;
  provider: string;
  auth: string;
  id: string;
  input: number;
  output: number;
};
type UsageRecord = Data & {
  alias?: string;
  model?: string;
  provider?: string;
  auth_index?: string;
  request_id?: string;
};

export function cleanEvent(raw: UsageRecord): UsageEvent {
  const t = Date.parse(String(raw.timestamp));
  return {
    at: Number.isNaN(t) ? Date.now() : t,
    latency: Number(raw.latency_ms) || 0,
    ttft: Number(raw.ttft_ms) || 0,
    failed: raw.failed === true,
    status: Number((raw.fail as Data | undefined)?.status_code) || (raw.failed === true ? 0 : 200),
    model: String(raw.alias || raw.model || "unknown"),
    provider: String(raw.provider || "unknown"),
    auth: String(raw.auth_index || ""),
    id: String(raw.request_id || ""),
    input: Number((raw.tokens as Data | undefined)?.input_tokens) || 0,
    output: Number((raw.tokens as Data | undefined)?.output_tokens) || 0,
  };
}
