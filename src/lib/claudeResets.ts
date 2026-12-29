// The requests that read a Claude account's usage, plan and usage resets, and use a reset.
import type { Credential } from "./api/credentials.ts";
import { claudeResets } from "./claudeUsage.ts";
import { ask } from "./providerRequest.ts";

const API = "https://api.anthropic.com/api";
const PROGRAM = "cedar_ember";
const header = {
  Authorization: "Bearer $TOKEN$",
  "Content-Type": "application/json",
  "anthropic-beta": "oauth-2025-04-20",
  "User-Agent": "claude-cli/2.1.280 (external, cli)",
};

const read = (a: Credential, path: string) => ask(a, { url: `${API}/${path}`, header });

export const readClaudeUsage = (a: Credential) => read(a, "oauth/usage");
export const readProfile = (a: Credential) => read(a, "oauth/profile");
export const readClaudeResets = async (a: Credential) =>
  claudeResets(await read(a, `oauth/usage?${PROGRAM}=1&skip_spend=1`));

const outcomes = new Map<unknown, "done" | "alreadyUsed" | "nothing" | "tooSoon" | "refused">([
  ["reset", "done"],
  ["already_used", "alreadyUsed"],
  ["not_limited", "nothing"],
  ["cooldown", "tooSoon"],
  ["ineligible", "refused"],
  ["unavailable", "refused"],
]);

/** Uses a reset of the grant `id`; the same `request` again never uses a second one. */
export async function spendClaudeReset(
  a: Credential,
  organization: string,
  id: string,
  request: string,
) {
  const url = `${API}/organizations/${encodeURIComponent(organization)}/reset_rate_limits`;
  const body = { program: PROGRAM, grant_id: id, request_id: request };
  return outcomes.get((await ask(a, { method: "POST", url, header, body })).result);
}
