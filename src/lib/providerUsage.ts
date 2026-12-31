// What a quota check asks each provider, one request after another. A part that a later answer of
// Codex or Claude does not tell is left out: only their first decides whether the check failed.
import type { AccountUsage } from "./accountUsage.ts";
import { readAntigravity } from "./antigravityQuota.ts";
import type { Credential } from "./api/credentials.ts";
import { readClaudeResets, readClaudeUsage, readProfile } from "./claudeResets.ts";
import { claudePlan, organizationOf } from "./claudeUsage.ts";
import { listCodexResets, readCodexUsage, readSubscriptionEnd } from "./codexCredits.ts";
import { codexUsage } from "./codexUsage.ts";
import { provider } from "./credentials.ts";
import { ask } from "./providerRequest.ts";
import { quotaWindows, type Window } from "./quotaWindows.ts";
import { readXaiUsage } from "./xaiUsage.ts";

/** `at`: when the windows were read. */
type Read = { at: number; windows: Window[]; usage?: AccountUsage };

const orNothing = <T>(part: Promise<T>) => part.catch(() => undefined);

async function readCodex(a: Credential): Promise<Read> {
  const payload = await readCodexUsage(a);
  const read = { at: Date.now(), windows: quotaWindows("codex", payload) };
  const usage = codexUsage(payload);
  const subscribedUntil = await orNothing(readSubscriptionEnd(a));
  // A list that cannot be read leaves the number of resets standing.
  const list = usage.resets ? await orNothing(listCodexResets(a)) : undefined;
  return { ...read, usage: { ...usage, subscribedUntil, list } };
}

async function readClaude(a: Credential): Promise<Read> {
  const payload = await readClaudeUsage(a);
  const read = { at: Date.now(), windows: quotaWindows("claude", payload) };
  const profile = await orNothing(readProfile(a));
  if (!profile) return { ...read, usage: {} };
  const organization = organizationOf(profile);
  // Without its organization no reset could be used.
  const resets = organization ? await orNothing(readClaudeResets(a)) : undefined;
  return { ...read, usage: { plan: claudePlan(profile), organization, ...resets } };
}

const readKimi =
  (url: string) =>
  async (a: Credential): Promise<Read> => {
    const header = { Authorization: "Bearer $TOKEN$", "Content-Type": "application/json" };
    const payload = await ask(a, { url, header });
    return { at: Date.now(), windows: quotaWindows("kimi", payload) };
  };

const readers: Record<string, (a: Credential) => Promise<Read>> = {
  claude: readClaude,
  codex: readCodex,
  antigravity: async (a) => ({ ...(await readAntigravity(a)), at: Date.now() }),
  kimi: readKimi("https://api.kimi.com/coding/v1/usages"),
  "kimi-ai": readKimi("https://api.kimi.ai/coding/v1/usages"),
  xai: readXaiUsage,
};

export const hasUsage = (a: Credential) => !!readers[provider(a)];
export const readUsage = (a: Credential) => readers[provider(a)](a);
